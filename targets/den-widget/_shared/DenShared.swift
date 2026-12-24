// Built into both Den and its widget (that's what _shared does).
// The widget's data, and the action behind the Control Center button.

import AppIntents
import Foundation

let denStore = UserDefaults(suiteName: "group.com.brianmangaru.den") ?? .standard

/// Written by the app (src/widget.ts). Keep the names the same in both.
struct WidgetData: Codable {
  struct Tile: Codable {
    var id: String
    var name: String
    var symbol: String
    var color: String
    var deep: String
  }
  struct Charge: Codable {
    var id: String
    /// ms since 1970; 0 = no set time (an iPhone or iPad on your automation).
    var offAt: Double
  }

  var tiles: [Tile]
  var charges: [Charge]
  var sleepOffAt: Double

  /// Before Den has been opened once.
  static let first = WidgetData(
    tiles: [
      Tile(id: "phone", name: "iPhone/iPad", symbol: "ipad.and.iphone", color: "#5AA9FF", deep: "#16324F"),
      Tile(id: "airpods", name: "AirPods/Other", symbol: "airpodspro", color: "#4FD1C5", deep: "#173A38"),
      Tile(id: "jbl", name: "JBL speaker", symbol: "hifispeaker", color: "#FFB86B", deep: "#3A2A17"),
    ],
    charges: [],
    sleepOffAt: 0
  )

  static func load() -> WidgetData {
    guard let text = denStore.string(forKey: "den.widget"), let data = text.data(using: .utf8) else { return first }
    return (try? JSONDecoder().decode(WidgetData.self, from: data)) ?? first
  }
}

/// Opens Den on "What are you charging?". The app reads where to go when it comes to the front.
@available(iOS 18.0, *)
struct OpenChargeIntent: AppIntent {
  static let title: LocalizedStringResource = "Charge something"
  static let description = IntentDescription("Opens Den so you can pick what you're charging.")
  static let openAppWhenRun: Bool = true

  @MainActor
  func perform() async throws -> some IntentResult {
    denStore.set("charge", forKey: "den.open")
    return .result()
  }
}
