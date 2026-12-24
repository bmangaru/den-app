import ExpoModulesCore
import Foundation

/// Listens for the Lights widget's buttons. iOS starts Den in the background for a tap, before any of
/// the app's screens exist, so this hooks in as early as it can.
public class DenHomeAppDelegate: ExpoAppDelegateSubscriber {
  public func subscriberDidRegister() {
    WidgetSwitch.shared.listen()
  }
}

/// The other half is LightSwitch in targets/den-widget/_shared/LightSwitch.swift. The two are built
/// separately, so they talk through notifications inside the app. Keep the names the same in both.
final class WidgetSwitch {
  static let shared = WidgetSwitch()
  private var watch: NSObjectProtocol?

  func listen() {
    guard watch == nil else { return }
    watch = NotificationCenter.default.addObserver(forName: Notification.Name("den.switch.ask"), object: nil, queue: .main) { note in
      let info = note.userInfo ?? [:]
      guard let token = info["token"] as? String, let ids = info["ids"] as? [String] else { return }
      let offOnly = info["offOnly"] as? Bool ?? false
      HomeBox.shared.flip(ids, offOnly: offOnly) { answer in
        NotificationCenter.default.post(name: Notification.Name("den.switch.answer"), object: nil, userInfo: ["token": token, "answer": answer])
      }
    }
  }
}
