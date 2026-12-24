import ExpoModulesCore
import Foundation
import UIKit
import UserNotifications
import WidgetKit

private let group = "group.com.brianmangaru.den"
private let layoutKey = "den.layout"

/// Den's native side: Apple Home (HomeBox.swift), this device's battery, the shared layout in
/// iCloud, the widget's data, "it's done" notifications, and the Hue Bridge (HueLink.swift).
public class DenHomeModule: Module {
  private lazy var home = HomeBox()
  private var cloudWatch: NSObjectProtocol?
  private let store = UserDefaults(suiteName: group) ?? .standard

  public func definition() -> ModuleDefinition {
    Name("DenHome")
    Events("onHome", "onLayout")

    OnCreate {
      // iCloud sends the layout here when your other device changes it.
      let cloud = NSUbiquitousKeyValueStore.default
      self.cloudWatch = NotificationCenter.default.addObserver(forName: NSUbiquitousKeyValueStore.didChangeExternallyNotification, object: cloud, queue: .main) { [weak self] _ in
        self?.sendEvent("onLayout", ["text": cloud.string(forKey: layoutKey) ?? ""])
      }
      cloud.synchronize()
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

    // ---------------- Hue Bridge ----------------

    /// One request to the bridge on your Wi-Fi. status 0 = no answer, and text says why.
    AsyncFunction("hueSend") { (host: String, bridgeId: String, method: String, path: String, key: String, body: String, promise: Promise) in
      HueLink(bridgeId: bridgeId).send(host: host, method: method, path: path, key: key, body: body) { status, text in
        let answer: [String: Any] = ["status": status, "text": text]
        promise.resolve(answer)
      }
    }

    Function("secretRead") { (name: String) -> String in
      return Secret.read(name)
    }

    Function("secretWrite") { (name: String, text: String) -> Void in
      Secret.write(name, text)
    }

    // ---------------- The layout, shared through iCloud ----------------

    Function("cloudRead") { () -> String in
      return NSUbiquitousKeyValueStore.default.string(forKey: layoutKey) ?? ""
    }

    Function("cloudWrite") { (text: String) -> Void in
      NSUbiquitousKeyValueStore.default.set(text, forKey: layoutKey)
      NSUbiquitousKeyValueStore.default.synchronize()
    }

    /// True when you're signed in to iCloud.
    Function("cloudOn") { () -> Bool in
      return FileManager.default.ubiquityIdentityToken != nil
    }

    // ---------------- Widget ----------------

    Function("setWidget") { (json: String) -> Void in
      self.store.set(json, forKey: "den.widget")
      WidgetCenter.shared.reloadAllTimelines()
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
