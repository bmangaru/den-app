import CoreBluetooth
import Foundation

/// A one-time look at what AirPods share over Bluetooth, to find out if Den can read their battery.
/// It only looks at things already connected to this device, and writes a short report you can read.
final class AirPodsProbe: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private let batteryService = CBUUID(string: "180F")
  private let batteryLevel = CBUUID(string: "2A19")
  private let infoService = CBUUID(string: "180A")

  private var central: CBCentralManager?
  private var held: [CBPeripheral] = []
  private var lines: [String] = []
  private var levels: [Int] = []
  private var seen = Set<UUID>()
  private var done: (([String: Any]) -> Void)?

  func run(_ done: @escaping ([String: Any]) -> Void) {
    self.done = done
    central = CBCentralManager(delegate: self, queue: .main)
    DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in self?.finish() }
  }

  private func finish() {
    guard let done = done else { return }
    self.done = nil
    if central?.state == .poweredOn {
      central?.stopScan()
      for p in held { central?.cancelPeripheralConnection(p) }
    }
    if lines.isEmpty { lines.append("Nothing found") }
    done(["levels": levels, "report": lines.joined(separator: "\n")])
  }

  private func isWanted(_ name: String) -> Bool {
    let n = name.lowercased()
    return n.contains("airpod") || n.contains("beats") || n.contains("jbl")
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    switch central.state {
    case .poweredOn: break
    case .unauthorized:
      lines.append("Bluetooth is off for Den in Settings")
      return finish()
    case .poweredOff:
      lines.append("Bluetooth is off")
      return finish()
    case .unsupported:
      lines.append("No Bluetooth here")
      return finish()
    default: return
    }
    let connected = central.retrieveConnectedPeripherals(withServices: [batteryService, infoService])
    lines.append("Connected now: \(connected.count)")
    for p in connected {
      held.append(p)
      seen.insert(p.identifier)
      lines.append("• \(p.name ?? "No name")")
      p.delegate = self
      central.connect(p, options: nil)
    }
    central.scanForPeripherals(withServices: nil, options: nil)
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
    let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
    guard isWanted(name), !seen.contains(peripheral.identifier) else { return }
    seen.insert(peripheral.identifier)
    held.append(peripheral)
    lines.append("Nearby: \(name)")
    if let data = advertisementData[CBAdvertisementDataManufacturerDataKey] as? Data { lines.append("  sends \(data.count) bytes") }
    peripheral.delegate = self
    central.connect(peripheral, options: nil)
  }

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    peripheral.discoverServices(nil)
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    lines.append("\(peripheral.name ?? "?"): couldn't connect")
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    let services = peripheral.services ?? []
    lines.append("\(peripheral.name ?? "?"): \(services.count) services, battery \(services.contains { $0.uuid == batteryService } ? "yes" : "no")")
    for s in services where s.uuid == batteryService { peripheral.discoverCharacteristics([batteryLevel], for: s) }
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    for c in service.characteristics ?? [] where c.uuid == batteryLevel { peripheral.readValue(for: c) }
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    if let byte = characteristic.value?.first {
      levels.append(Int(byte))
      lines.append("\(peripheral.name ?? "?"): battery \(byte)%")
    } else if let error = error {
      lines.append("\(peripheral.name ?? "?"): \(error.localizedDescription)")
    }
  }
}
