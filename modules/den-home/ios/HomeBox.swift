import Foundation
import HomeKit
import UIKit

/// Every timer and scene Den makes in Apple Home starts with this, so it only ever touches its own.
private let prefix = "Den "

/// Small holders, so callbacks can add to them safely.
private final class Failures { var ids = Set<String>() }
private final class Once { var ran = false }
private final class Seen {
  var up: [String] = []
  var on = false
  var refused = false
}

/// "Handler does not support background access": Apple Home only talks to the app in front.
private func isRefusal(_ error: Error) -> Bool {
  let e = error as NSError
  return e.domain == HMErrorDomain && e.code == 80
}

/// What Den reads from each light or outlet.
private let readTypes = [HMCharacteristicTypePowerState, HMCharacteristicTypeBrightness, HMCharacteristicTypeHue, HMCharacteristicTypeSaturation, HMCharacteristicTypeColorTemperature]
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
  /// One for the whole app: the screens and the Lights widget's buttons share it.
  static let shared = HomeBox()

  var onChange: (([String: Any]) -> Void)?

  private var manager: HMHomeManager?
  private var loaded = false
  /// Services that didn't answer the last time Den asked.
  private var silent = Set<UUID>()
  private var watching = Set<UUID>()
  private var emitQueued = false
  /// Names of timers being saved right now, so the clean-up leaves them alone.
  private var saving = Set<String>()
  /// Apple Home refused the last change because Den was in the background.
  private var refused = false
  /// Waiting for Apple Home to load.
  private var waiting: [() -> Void] = []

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
    let ready = waiting
    waiting = []
    ready.forEach { $0() }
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

  func refresh() { refresh {} }

  /// Asks everything again. `done` runs once they've all answered, or after 5 seconds.
  func refresh(_ done: @escaping () -> Void) {
    guard let home = current else {
      emit()
      return done()
    }
    home.delegate = self
    let wait = DispatchGroup()
    for service in services() {
      service.accessory?.delegate = self
      let id = service.uniqueIdentifier
      for type in readTypes {
        guard let c = characteristic(service, type) else { continue }
        wait.enter()
        c.readValue { [weak self] error in
          if let self = self {
            if type == HMCharacteristicTypePowerState {
              if let error = error {
                if !isRefusal(error) { self.silent.insert(id) }
              } else {
                self.silent.remove(id)
              }
            }
            self.emit()
          }
          wait.leave()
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
    let once = Once()
    let finish: () -> Void = {
      if once.ran { return }
      once.ran = true
      done()
    }
    wait.notify(queue: .main, execute: finish)
    DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: finish)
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
      if let h = characteristic(s, HMCharacteristicTypeHue), let sat = characteristic(s, HMCharacteristicTypeSaturation) {
        row["hue"] = (h.value as? NSNumber)?.doubleValue ?? 0
        row["sat"] = (sat.value as? NSNumber)?.doubleValue ?? 0
      }
      if let t = characteristic(s, HMCharacteristicTypeColorTemperature) {
        row["temp"] = (t.value as? NSNumber)?.doubleValue ?? 370
        row["tempMin"] = t.metadata?.minimumValue?.doubleValue ?? 153
        row["tempMax"] = t.metadata?.maximumValue?.doubleValue ?? 500
      }
      return row
    }
    let timers: [[String: Any]] = denTimers().map { t in
      var row: [String: Any] = [
        "name": t.name,
        "deviceIds": targets(of: t).map { $0.uuidString },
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

  private struct Change {
    let id: String
    let type: String
    let value: NSNumber
  }

  /// Sends every change at once. Calls back with the ids that didn't take one.
  private func write(_ changes: [Change], _ done: @escaping ([String]) -> Void) {
    let wait = DispatchGroup()
    let failed = Failures()
    for change in changes {
      guard let s = service(change.id), let c = characteristic(s, change.type) else {
        failed.ids.insert(change.id)
        continue
      }
      wait.enter()
      c.writeValue(change.value) { [weak self] error in
        if let error = error {
          failed.ids.insert(change.id)
          // Refused because Den is in the background: the light itself is fine.
          if isRefusal(error) { self?.refused = true } else { self?.silent.insert(s.uniqueIdentifier) }
        } else {
          self?.silent.remove(s.uniqueIdentifier)
        }
        wait.leave()
      }
    }
    wait.notify(queue: .main) { [weak self] in
      self?.emit()
      done(Array(failed.ids))
    }
  }

  func setPower(_ ids: [String], on: Bool, done: @escaping ([String]) -> Void) {
    write(ids.map { Change(id: $0, type: HMCharacteristicTypePowerState, value: NSNumber(value: on)) }, done)
  }

  func setBrightness(_ ids: [String], level: Int, done: @escaping ([String]) -> Void) {
    write(ids.map { Change(id: $0, type: HMCharacteristicTypeBrightness, value: NSNumber(value: max(1, min(100, level)))) }, done)
  }

  func setColor(_ ids: [String], hues: [Double], sats: [Double], done: @escaping ([String]) -> Void) {
    var changes: [Change] = []
    for (i, id) in ids.enumerated() where i < hues.count && i < sats.count {
      let hue: Double = max(0, min(360, hues[i].rounded()))
      let sat: Double = max(0, min(100, sats[i].rounded()))
      changes.append(Change(id: id, type: HMCharacteristicTypeHue, value: NSNumber(value: hue)))
      changes.append(Change(id: id, type: HMCharacteristicTypeSaturation, value: NSNumber(value: sat)))
    }
    write(changes, done)
  }

  func setWhite(_ ids: [String], mireds: Int, done: @escaping ([String]) -> Void) {
    let changes: [Change] = ids.map { id in
      var value = Double(mireds)
      // Stay inside what this light can do.
      if let s = service(id), let range = characteristic(s, HMCharacteristicTypeColorTemperature)?.metadata {
        let lowest: Double = range.minimumValue?.doubleValue ?? value
        let highest: Double = range.maximumValue?.doubleValue ?? value
        value = max(lowest, min(highest, value))
      }
      return Change(id: id, type: HMCharacteristicTypeColorTemperature, value: NSNumber(value: Int(value)))
    }
    write(changes) { [weak self] failed in
      // Its hue and saturation follow the white, but Apple Home only knows once it asks.
      for id in ids {
        guard let self = self, let s = self.service(id) else { continue }
        for type in [HMCharacteristicTypeHue, HMCharacteristicTypeSaturation] {
          self.characteristic(s, type)?.readValue { [weak self] _ in self?.emit() }
        }
      }
      done(failed)
    }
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

  // MARK: The Lights widget's buttons

  /// On if they're all off, else off. The widget can be out of date, so it asks the lights first.
  /// Answers "on" or "off" (what they are now), "blocked" (Apple Home won't work in the background),
  /// or "failed" (they didn't answer).
  func flip(_ ids: [String], offOnly: Bool, done: @escaping (String) -> Void) {
    let once = Once()
    let finish: (String) -> Void = { answer in
      if once.ran { return }
      once.ran = true
      done(answer)
    }
    start()
    let go: () -> Void = { [weak self] in
      guard let self = self else { return finish("failed") }
      self.look(at: ids) { up, anyOn, blocked in
        if up.isEmpty { return finish(blocked ? "blocked" : "failed") }
        if offOnly && !anyOn { return finish("off") }
        let on = !offOnly && !anyOn
        self.setPower(up, on: on) { failed in
          if failed.count < up.count { return finish(on ? "on" : "off") }
          finish(self.refused ? "blocked" : "failed")
        }
      }
    }
    if loaded { return go() }
    waiting.append(go)
    // It never loaded: that's how a refusal looks too, so try again with Den open.
    DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self] in
      if self?.loaded != true { finish("blocked") }
    }
  }

  /// Which of these answer, whether any is on, and whether Apple Home refused. Takes 3 seconds at most.
  private func look(at ids: [String], done: @escaping ([String], Bool, Bool) -> Void) {
    refused = false
    let wait = DispatchGroup()
    let seen = Seen()
    for id in ids {
      guard let s = service(id), let power = characteristic(s, HMCharacteristicTypePowerState) else { continue }
      wait.enter()
      power.readValue { error in
        if let error = error {
          if isRefusal(error) { seen.refused = true }
        } else {
          seen.up.append(id)
          if (power.value as? NSNumber)?.boolValue == true { seen.on = true }
        }
        wait.leave()
      }
    }
    let once = Once()
    let finish: () -> Void = {
      if once.ran { return }
      once.ran = true
      done(seen.up, seen.on, seen.refused)
    }
    wait.notify(queue: .main, execute: finish)
    DispatchQueue.main.asyncAfter(deadline: .now() + 3, execute: finish)
  }

  // MARK: Off timers (saved in Apple Home, run by your Apple TV)

  private func denTimers() -> [HMTimerTrigger] {
    return (current?.triggers ?? []).compactMap { $0 as? HMTimerTrigger }.filter { $0.name.hasPrefix(prefix) }
  }

  /// The lights or plugs a Den timer turns off.
  private func targets(of trigger: HMTrigger) -> [UUID] {
    var found: [UUID] = []
    for set in trigger.actionSets {
      for action in set.actions {
        if let write = action as? HMCharacteristicWriteAction<NSCopying>, let id = write.characteristic.service?.uniqueIdentifier { found.append(id) }
      }
    }
    return found
  }

  private func touches(_ trigger: HMTrigger, _ ids: [String]) -> Bool {
    return targets(of: trigger).contains(where: { ids.contains($0.uuidString) })
  }

  private func timers(for ids: [String]) -> [HMTimerTrigger] {
    return denTimers().filter { touches($0, ids) }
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

  func clearOffTimer(ids: [String], done: @escaping () -> Void) {
    remove(timers(for: ids), done)
  }

  func setOffTimer(name: String, ids: [String], fireAt: Date, done: @escaping (String) -> Void) {
    var switches: [HMCharacteristic] = []
    for id in ids {
      if let s = service(id), let power = characteristic(s, HMCharacteristicTypePowerState) { switches.append(power) }
    }
    guard let home = current, !switches.isEmpty else {
      return done("Den can't find that in Apple Home")
    }
    // The old timers for these go first, and any other one that has the same name.
    let old = denTimers().filter { $0.name == name || touches($0, ids) }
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
          self.addOffs(switches, to: set) { error in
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

  /// Adds "turn off" for each switch, one after the other.
  private func addOffs(_ switches: [HMCharacteristic], to set: HMActionSet, done: @escaping (Error?) -> Void) {
    guard let next = switches.first else { return done(nil) }
    let off = HMCharacteristicWriteAction(characteristic: next, targetValue: NSNumber(value: false))
    set.addAction(off) { [weak self] error in
      guard error == nil, let self = self else { return done(error) }
      self.addOffs(Array(switches.dropFirst()), to: set, done: done)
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
