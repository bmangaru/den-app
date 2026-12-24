// Built into both Den and its widget.
// The Lights widget's data, and the action behind its buttons.

import AppIntents
import Foundation
import WidgetKit

let lightsWidgetKind = "com.brianmangaru.den.lights"

/// Written by the app (lightsData in src/widget.ts). Keep the names the same in both.
struct LightsData: Codable {
  struct Tile: Codable, Identifiable {
    var id: String
    var name: String
    var symbol: String
    var color: String
    var deep: String
    /// Apple Home's id for each light, whether it's on, and the color it shows when it is.
    var ids: [String]
    var lit: [Bool]
    var paints: [String]

    var on: Bool { return lit.contains(true) }
  }

  var tiles: [Tile]
  /// Everything All off turns off.
  var all: [String]

  static func load() -> LightsData {
    guard let text = denStore.string(forKey: "den.lights"), let data = text.data(using: .utf8) else { return LightsData(tiles: [], all: []) }
    return (try? JSONDecoder().decode(LightsData.self, from: data)) ?? LightsData(tiles: [], all: [])
  }

  func save() {
    guard let data = try? JSONEncoder().encode(self), let text = String(data: data, encoding: .utf8) else { return }
    denStore.set(text, forKey: "den.lights")
  }
}

/// A light's power button, or All off. LiveActivityIntent makes iOS run it inside Den, in the
/// background: the widget itself isn't allowed to use Apple Home.
@available(iOS 18.0, *)
struct SwitchLightIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Switch a light"
  static let isDiscoverable: Bool = false

  /// It may bring Den to the front, but only when Apple Home won't answer in the background.
  @available(iOS 26.0, *)
  static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }

  /// The tile's id. Empty = All off.
  @Parameter(title: "Light")
  var tile: String

  init() {}
  init(tile: String) { self.tile = tile }

  func perform() async throws -> some IntentResult {
    let data = LightsData.load()
    let offOnly = tile.isEmpty
    let ids: [String] = offOnly ? data.all : (data.tiles.first(where: { $0.id == tile })?.ids ?? [])
    guard !ids.isEmpty else { return .result() }

    var answer = await LightSwitch.ask(ids, offOnly: offOnly)
    if answer == "blocked" {
      if #available(iOS 26.0, *) {
        do {
          try await continueInForeground(alwaysConfirm: false)
          answer = await LightSwitch.ask(ids, offOnly: offOnly)
        } catch {
          answer = "failed"
        }
      }
    }
    if answer == "on" || answer == "off" { LightSwitch.remember(ids, on: answer == "on") }
    WidgetCenter.shared.reloadTimelines(ofKind: lightsWidgetKind)
    return .result()
  }
}

/// Talks to WidgetSwitch in modules/den-home/ios, inside the app.
enum LightSwitch {
  /// "on" or "off" = what the lights are now. "blocked" = Apple Home won't answer in the background.
  /// "failed" = the lights didn't answer.
  static func ask(_ ids: [String], offOnly: Bool) async -> String {
    // In the widget itself nobody is listening.
    if Bundle.main.bundlePath.hasSuffix(".appex") { return "blocked" }
    let token = UUID().uuidString
    return await withCheckedContinuation { (reply: CheckedContinuation<String, Never>) in
      DispatchQueue.main.async {
        let waiter = SwitchWaiter(reply)
        waiter.watch = NotificationCenter.default.addObserver(forName: Notification.Name("den.switch.answer"), object: nil, queue: .main) { note in
          guard note.userInfo?["token"] as? String == token else { return }
          waiter.finish(note.userInfo?["answer"] as? String ?? "failed")
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 15) { waiter.finish("failed") }
        NotificationCenter.default.post(name: Notification.Name("den.switch.ask"), object: nil, userInfo: ["token": token, "ids": ids, "offOnly": offOnly])
      }
    }
  }

  /// Puts the new state in the widget's data, so it's right even when Den's screens never opened.
  static func remember(_ ids: [String], on: Bool) {
    var data = LightsData.load()
    for t in data.tiles.indices {
      for i in data.tiles[t].ids.indices where i < data.tiles[t].lit.count && ids.contains(data.tiles[t].ids[i]) {
        data.tiles[t].lit[i] = on
      }
    }
    data.save()
  }
}

/// Answers once, however many times it's told. Only used on the main queue.
private final class SwitchWaiter: @unchecked Sendable {
  var watch: NSObjectProtocol?
  private var reply: CheckedContinuation<String, Never>?

  init(_ reply: CheckedContinuation<String, Never>) { self.reply = reply }

  func finish(_ answer: String) {
    guard let reply = reply else { return }
    self.reply = nil
    if let watch = watch { NotificationCenter.default.removeObserver(watch) }
    watch = nil
    reply.resume(returning: answer)
  }
}
