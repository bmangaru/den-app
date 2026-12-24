import Foundation
import HomeKit
import UIKit

/// Every timer and scene Den makes in Apple Home starts with this, so it only ever touches its own.
private let prefix = "Den "

/// Small holders, so callbacks can add to them safely.
private final class Failures { var ids: [String] = [] }
private final class KeepAlive {
  private var task = UIBackgroundTaskIdentifier.invalid
  func begin() {
    task = UIApplication.shared.beginBackgroundTask(withName: "Den charger") { [weak self] in self?.end() }
  }
  func end() {
    guard task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
    task = .invalid
  }
}

/// Talks to Apple Home. Everything here runs on the main queue, where HomeKit also calls back.
final class HomeBox: NSObject, HMHomeManagerDelegate, HMHomeDelegate, HMAccessoryDelegate {
  var onChange: (([String: Any]) -> Void)?

  private var manager: HMHomeManager?
  private var loaded = false
  /// Services that didn't answer the last time Den asked.
  private var silent = Set<UUID>()
  private var watching = Set<UUID>()
  private var emitQueued = false
  /// Names of timers being saved right now, so the clean-up leaves them alone.
  private var saving = Set<String>()

  // MARK: Connecting

  func start() {
    if manager == nil {
      let m = HMHomeManager()
      m.delegate = self
      manager = m
    }
    emit()
  }

  /// Your home. (Not called "home": the delegate methods below already use that name.)
  private var current: HMHome? {
    guard let homes = manager?.homes else { return nil }
    return homes.first(where: { $0.isPrimary }) ?? homes.first
  }

  func homeManagerDidUpdateHomes(_ manager: HMHomeManager) {
    loaded = true
    current?.delegate = self
    sweep()
    refresh()
  }

  func homeManager(_ manager: HMHomeManager, didUpdate status: HMHomeManagerAuthorizationStatus) {
    emit()
  }

  // MARK: Changes from Apple Home

  func homeDidUpdateName(_ home: HMHome) { emit() }
  func home(_ home: HMHome, didAdd accessory: HMAccessory) { refresh() }
  func home(_ home: HMHome, didRemove accessory: HMAccessory) { emit() }
  func home(_ home: HMHome, didUpdate room: HMRoom, for accessory: HMAccessory) { emit() }
  func home(_ home: HMHome, didUpdateNameFor room: HMRoom) { emit() }
  func home(_ home: HMHome, didAdd trigger: HMTrigger) { emit() }
  func home(_ home: HMHome, didRemove trigger: HMTrigger) { emit() }
  func home(_ home: HMHome, didUpdate trigger: HMTrigger) { emit() }
  func home(_ home: HMHome, didUpdate homeHubState: HMHomeHubState) { emit() }

  func accessoryDidUpdateName(_ accessory: HMAccessory) { emit() }
  func accessory(_ accessory: HMAccessory, didUpdateNameFor service: HMService) { emit() }
  func accessoryDidUpdateServices(_ accessory: HMAccessory) { refresh() }

  func accessoryDidUpdateReachability(_ accessory: HMAccessory) {
    if accessory.isReachable { refresh() } else { emit() }
  }

  func accessory(_ accessory: HMAccessory, service: HMService, didUpdateValueFor characteristic: HMCharacteristic) {
    silent.remove(service.uniqueIdentifier)
    emit()
  }

  // MARK: Reading

  private func services() -> [HMService] {
    guard let home = current else { return [] }
    let wanted = [HMServiceTypeLightbulb, HMServiceTypeOutlet, HMServiceTypeSwitch]
    return home.accessories.flatMap { $0.services }.filter { wanted.contains($0.serviceType) && $0.isUserInteractive }
  }

  private func service(_ id: String) -> HMService? {
    return services().first { $0.uniqueIdentifier.uuidString == id }
  }

  private func characteristic(_ service: HMService, _ type: String) -> HMCharacteristic? {
    return service.characteristics.first { $0.characteristicType == type }
  }

  /// The name you gave it. Apple Home can keep it on the accessory or on its service, and the other
  /// one may still say what the maker called it, so skip names that match the maker's.
  private func displayName(_ service: HMService) -> String {
    guard let accessory = service.accessory else { return service.name }
    var factory = Set<String>()
    for s in accessory.services {
      if let c = characteristic(s, HMCharacteristicTypeName), let v = c.value as? String { factory.insert(v) }
    }
    let siblings = services().filter { $0.accessory == accessory }.count
    let names = siblings > 1 ? [service.name] : [service.name, accessory.name]
    return names.first { !$0.isEmpty && !factory.contains($0) } ?? (siblings > 1 ? service.name : accessory.name)
  }

  func refresh() {
    guard let home = current else { return emit() }
    home.delegate = self
    for service in services() {
      service.accessory?.delegate = self
      let id = service.uniqueIdentifier
      for type in [HMCharacteristicTypePowerState, HMCharacteristicTypeBrightness] {
        guard let c = characteristic(service, type) else { continue }
        c.readValue { [weak self] error in
          guard let self = self else { return }
          if type == HMCharacteristicTypePowerState {
            if error == nil { self.silent.remove(id) } else { self.silent.insert(id) }
          }
          self.emit()
        }
        // Hear about changes made from Apple Home, Siri or a switch on the wall.
        if !watching.contains(c.uniqueIdentifier), c.properties.contains(HMCharacteristicPropertySupportsEventNotification) {
          c.enableNotification(true) { [weak self] error in
            if error == nil { self?.watching.insert(c.uniqueIdentifier) }
          }
        }
      }
    }
    emit()
  }

  /// Sends the whole picture to the app, at most about seven times a second.
  private func emit() {
    if emitQueued { return }
    emitQueued = true
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
      guard let self = self else { return }
      self.emitQueued = false
      self.onChange?(self.snapshot())
    }
  }

  private func snapshot() -> [String: Any] {
    var status = "loading"
    if let auth = manager?.authorizationStatus, auth.contains(.determined), !auth.contains(.authorized) {
      status = "denied"
    } else if loaded {
      status = current == nil ? "noHome" : "ready"
    }
    guard status == "ready", let home = current else {
      return ["status": status, "homeName": "", "hub": "none", "devices": [[String: Any]](), "timers": [[String: Any]]()]
    }
    let devices: [[String: Any]] = services().map { s in
      let light = s.serviceType == HMServiceTypeLightbulb
      var row: [String: Any] = [
        "id": s.uniqueIdentifier.uuidString,
        "name": displayName(s),
        "room": s.accessory?.room?.name ?? "",
        "kind": light ? "light" : "outlet",
        "lamp": s.associatedServiceType == HMServiceTypeLightbulb,
        "reachable": (s.accessory?.isReachable ?? false) && !silent.contains(s.uniqueIdentifier),
        "on": (characteristic(s, HMCharacteristicTypePowerState)?.value as? NSNumber)?.boolValue ?? false,
      ]
      if let b = characteristic(s, HMCharacteristicTypeBrightness) { row["brightness"] = (b.value as? NSNumber)?.intValue ?? 100 }
      return row
    }
    let timers: [[String: Any]] = denTimers().map { t in
      var row: [String: Any] = [
        "name": t.name,
        "deviceId": target(of: t)?.uuidString ?? "",
        "fireAt": t.fireDate.timeIntervalSince1970 * 1000,
        "enabled": t.isEnabled,
      ]
      if let fired = t.lastFireDate { row["firedAt"] = fired.timeIntervalSince1970 * 1000 }
      return row
    }
    let hub: String
    switch home.homeHubState {
    case .connected: hub = "connected"
    case .disconnected: hub = "disconnected"
    default: hub = "none"
    }
    return ["status": status, "homeName": home.name, "hub": hub, "devices": devices, "timers": timers]
  }

  // MARK: Switching

  private func write(_ ids: [String], _ type: String, _ value: Any, _ done: @escaping ([String]) -> Void) {
    let wait = DispatchGroup()
    let failed = Failures()
    for id in ids {
      guard let s = service(id), let c = characteristic(s, type) else {
        failed.ids.append(id)
        continue
      }
      wait.enter()
      c.writeValue(value) { [weak self] error in
        if error != nil {
          failed.ids.append(id)
          self?.silent.insert(s.uniqueIdentifier)
        } else {
          self?.silent.remove(s.uniqueIdentifier)
        }
        wait.leave()
      }
    }
    wait.notify(queue: .main) { [weak self] in
      self?.emit()
      done(failed.ids)
    }
  }

  func setPower(_ ids: [String], on: Bool, done: @escaping ([String]) -> Void) {
    write(ids, HMCharacteristicTypePowerState, NSNumber(value: on), done)
  }

  func setBrightness(_ ids: [String], level: Int, done: @escaping ([String]) -> Void) {
    write(ids, HMCharacteristicTypeBrightness, NSNumber(value: max(1, min(100, level))), done)
  }

  func cycle(_ id: String, done: @escaping (String) -> Void) {
    // Keep going if you leave the app in the 2 seconds between off and on.
    let awake = KeepAlive()
    awake.begin()
    let finish: (String) -> Void = { problem in
      done(problem)
      awake.end()
    }
    setPower([id], on: false) { [weak self] failed in
      guard failed.isEmpty else { return finish("The plug didn't answer") }
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
        guard let self = self else { return finish("Den was closed") }
        self.setPower([id], on: true) { failed in
          finish(failed.isEmpty ? "" : "The plug turned off but not back on")
        }
      }
    }
  }

  // MARK: Off timers (saved in Apple Home, run by your Apple TV)

  private func denTimers() -> [HMTimerTrigger] {
    return (current?.triggers ?? []).compactMap { $0 as? HMTimerTrigger }.filter { $0.name.hasPrefix(prefix) }
  }

  /// The light or plug a Den timer turns off.
  private func target(of trigger: HMTrigger) -> UUID? {
    for set in trigger.actionSets {
      for action in set.actions {
        if let write = action as? HMCharacteristicWriteAction<NSCopying> { return write.characteristic.service?.uniqueIdentifier }
      }
    }
    return nil
  }

  private func remove(_ triggers: [HMTimerTrigger], _ done: @escaping () -> Void) {
    guard let home = current, !triggers.isEmpty else { return done() }
    let wait = DispatchGroup()
    for trigger in triggers {
      let sets = trigger.actionSets.filter { $0.name.hasPrefix(prefix) }
      wait.enter()
      home.removeTrigger(trigger) { _ in
        for set in sets {
          wait.enter()
          home.removeActionSet(set) { _ in wait.leave() }
        }
        wait.leave()
      }
    }
    wait.notify(queue: .main) { [weak self] in
      self?.emit()
      done()
    }
  }

  func clearOffTimer(id: String, done: @escaping () -> Void) {
    remove(denTimers().filter { target(of: $0)?.uuidString == id }, done)
  }

  func setOffTimer(name: String, id: String, fireAt: Date, done: @escaping (String) -> Void) {
    guard let home = current, let s = service(id), let power = characteristic(s, HMCharacteristicTypePowerState) else {
      return done("Den can't find that plug in Apple Home")
    }
    // The device's old timer goes first, and any other one that has the same name.
    let old = denTimers().filter { target(of: $0)?.uuidString == id || $0.name == name }
    saving.insert(name)
    remove(old) { [weak self] in
      guard let self = self else { return done("Den was closed") }
      let leftover = home.actionSets.first { $0.name == name }
      let fail: (HMActionSet?, HMTimerTrigger?, Error?) -> Void = { set, trigger, error in
        self.saving.remove(name)
        if let trigger = trigger { home.removeTrigger(trigger) { _ in } }
        if let set = set { home.removeActionSet(set) { _ in } }
        self.emit()
        done(error?.localizedDescription ?? "Apple Home didn't say why")
      }
      let build: () -> Void = {
        home.addActionSet(withName: name) { set, error in
          guard let set = set else { return fail(nil, nil, error) }
          let off = HMCharacteristicWriteAction(characteristic: power, targetValue: NSNumber(value: false))
          set.addAction(off) { error in
            if error != nil { return fail(set, nil, error) }
            let trigger = HMTimerTrigger(name: name, fireDate: fireAt, recurrence: nil)
            home.addTrigger(trigger) { error in
              if error != nil { return fail(set, nil, error) }
              trigger.addActionSet(set) { error in
                if error != nil { return fail(set, trigger, error) }
                trigger.enable(true) { error in
                  if error != nil { return fail(set, trigger, error) }
                  self.saving.remove(name)
                  self.emit()
                  done("")
                }
              }
            }
          }
        }
      }
      if let leftover = leftover { home.removeActionSet(leftover) { _ in build() } } else { build() }
    }
  }

  /// Tidies up timers that already ran, and any scene left behind without its timer.
  private func sweep() {
    guard let home = current else { return }
    let old = Date().addingTimeInterval(-12 * 3600)
    let done = denTimers().filter { !saving.contains($0.name) && ($0.lastFireDate != nil || $0.fireDate < old) }
    remove(done) { [weak self] in
      guard let self = self else { return }
      let used = Set(home.triggers.flatMap { $0.actionSets }.map { $0.uniqueIdentifier })
      for set in home.actionSets where set.name.hasPrefix(prefix) && !used.contains(set.uniqueIdentifier) && !self.saving.contains(set.name) {
        home.removeActionSet(set) { _ in }
      }
    }
  }
}
