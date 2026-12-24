import ExpoModulesCore
import Foundation
import Security
import UIKit
import UserNotifications
import WidgetKit

private let group = "group.com.brianmangaru.den"
private let layoutKey = "den.layout"

/// Den's native side: Apple Home (HomeBox.swift), this device's battery, the shared layout in
/// iCloud, the widgets' data and buttons (WidgetSwitch.swift), "it's done" notifications, and the
/// charging cards on the Lock Screen (ChargeCards.swift).
public class DenHomeModule: Module {
  private let home = HomeBox.shared
  private var cloudWatch: NSObjectProtocol?
  private let store = UserDefaults(suiteName: group) ?? .standard

  public func definition() -> ModuleDefinition {
    Name("DenHome")
    Events("onHome", "onLayout")

    OnCreate {
      // Your other device changed something in iCloud: the layout, or what it's charging.
      let cloud = NSUbiquitousKeyValueStore.default
      self.cloudWatch = NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: cloud, queue: .main) { [weak self] _ in
        self?.sendEvent("onLayout", ["text": cloud.string(forKey: layoutKey) ?? ""])
      }
      cloud.synchronize()
      // The Hue Bridge key from 1.1.0. Nothing uses it anymore.
      let old: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.brianmangaru.den", kSecAttrAccount as String: "hue"]
      SecItemDelete(old as CFDictionary)
    }

    OnDestroy {
      if let watch = self.cloudWatch { NotificationCenter.default.removeObserver(watch) }
    }

    // ---------------- Apple Home ----------------

    /// Connects to Apple Home (iOS asks for permission the first time). Changes arrive as "onHome".
    AsyncFunction("start") { () -> Void in
      self.home.onChange = { [weak self] snapshot in self?.sendEvent("onHome", snapshot) }
      self.home.start()
    }.runOnQueue(.main)

    /// Asks every light and outlet for its state again.
    /// Resolves once they've all answered, or after 5 seconds.
    AsyncFunction("refresh") { (promise: Promise) in
      self.home.refresh { promise.resolve(nil) }
    }.runOnQueue(.main)

    /// Resolves with the ids that didn't answer.
    AsyncFunction("setPower") { (ids: [String], on: Bool, promise: Promise) in
      self.home.setPower(ids, on: on) { failed in promise.resolve(failed) }
    }.runOnQueue(.main)

    AsyncFunction("setBrightness") { (ids: [String], level: Int, promise: Promise) in
      self.home.setBrightness(ids, level: level) { failed in promise.resolve(failed) }
    }.runOnQueue(.main)

    /// One color per light: hue 0–360 and saturation 0–100.
    AsyncFunction("setColor") { (ids: [String], hues: [Double], sats: [Double], promise: Promise) in
      self.home.setColor(ids, hues: hues, sats: sats) { failed in promise.resolve(failed) }
    }.runOnQueue(.main)

    /// A white, in mireds.
    AsyncFunction("setWhite") { (ids: [String], mireds: Int, promise: Promise) in
      self.home.setWhite(ids, mireds: mireds) { failed in promise.resolve(failed) }
    }.runOnQueue(.main)

    /// Off, 2 seconds, on: clears a timer the plug itself may be running. Resolves "" or what went wrong.
    AsyncFunction("cycle") { (id: String, promise: Promise) in
      self.home.cycle(id) { problem in promise.resolve(problem) }
    }.runOnQueue(.main)

    /// Saves a one-time "off" in Apple Home, replacing any Den timer for those devices. "" or what went wrong.
    AsyncFunction("setOffTimer") { (name: String, ids: [String], fireAtMs: Double, promise: Promise) in
      self.home.setOffTimer(name: name, ids: ids, fireAt: Date(timeIntervalSince1970: fireAtMs / 1000)) { problem in promise.resolve(problem) }
    }.runOnQueue(.main)

    AsyncFunction("clearOffTimer") { (ids: [String], promise: Promise) in
      self.home.clearOffTimer(ids: ids) { promise.resolve(nil) }
    }.runOnQueue(.main)

    // ---------------- This iPhone or iPad ----------------

    /// level 0–100 (-1 when unknown), charging, and the kind of device.
    AsyncFunction("battery") { () -> [String: Any] in
      let device = UIDevice.current
      if !device.isBatteryMonitoringEnabled { device.isBatteryMonitoringEnabled = true }
      let level = device.batteryLevel
      return [
        "level": level < 0 ? -1 : Int((level * 100).rounded()),
        "charging": device.batteryState == .charging || device.batteryState == .full,
        "pad": device.userInterfaceIdiom == .pad,
      ]
    }.runOnQueue(.main)

    // ---------------- The layout, shared through iCloud ----------------

    Function("cloudRead") { () -> String in
      return NSUbiquitousKeyValueStore.default.string(forKey: layoutKey) ?? ""
    }

    Function("cloudWrite") { (text: String) -> Void in
      NSUbiquitousKeyValueStore.default.set(text, forKey: layoutKey)
      NSUbiquitousKeyValueStore.default.synchronize()
    }

    /// What the iPad (or the iPhone) is charging on its automation. Each device only writes its own.
    Function("chargeRead") { (pad: Bool) -> String in
      return NSUbiquitousKeyValueStore.default.string(forKey: pad ? "den.charging.pad" : "den.charging.phone") ?? ""
    }

    Function("chargeWrite") { (pad: Bool, text: String) -> Void in
      NSUbiquitousKeyValueStore.default.set(text, forKey: pad ? "den.charging.pad" : "den.charging.phone")
      NSUbiquitousKeyValueStore.default.synchronize()
    }

    /// True when you're signed in to iCloud.
    Function("cloudOn") { () -> Bool in
      return FileManager.default.ubiquityIdentityToken != nil
    }

    // ---------------- Widgets and the Lock Screen ----------------

    Function("setWidget") { (json: String) -> Void in
      self.store.set(json, forKey: "den.widget")
      WidgetCenter.shared.reloadTimelines(ofKind: "com.brianmangaru.den.widget")
    }

    Function("setLights") { (json: String) -> Void in
      self.store.set(json, forKey: "den.lights")
      WidgetCenter.shared.reloadTimelines(ofKind: "com.brianmangaru.den.lights")
    }

    /// Makes the charging cards on the Lock Screen match this list. Empty = none.
    Function("showCards") { (json: String) -> Void in
      guard #available(iOS 16.2, *) else { return }
      DispatchQueue.main.async { ChargeCards.shared.show(json) }
    }

    /// Where the Control Center button asked to go ("charge"), once.
    Function("takeOpen") { () -> String in
      let open = self.store.string(forKey: "den.open") ?? ""
      if !open.isEmpty { self.store.removeObject(forKey: "den.open") }
      return open
    }

    // ---------------- Notifications (set on this device, no server) ----------------

    AsyncFunction("askNotify") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { ok, _ in promise.resolve(ok) }
    }

    Function("notify") { (id: String, title: String, body: String, atMs: Double) -> Void in
      let center = UNUserNotificationCenter.current()
      center.removePendingNotificationRequests(withIdentifiers: [id])
      let wait = atMs / 1000 - Date().timeIntervalSince1970
      guard wait > 1 else { return }
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = body
      content.sound = .default
      let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
      center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger), withCompletionHandler: nil)
    }

    Function("cancelNotify") { (id: String) -> Void in
      UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [id])
    }
  }
}
