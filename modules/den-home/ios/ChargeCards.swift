import ActivityKit
import Foundation

/// Same shape as ChargeActivityAttributes in targets/den-widget/_shared/ChargeCard.swift.
/// iOS matches the two by name, so keep them identical.
@available(iOS 16.2, *)
struct ChargeActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var startAt: Date
    /// nil = no end time yet (an iPhone or iPad whose charging speed Den is still learning).
    var endAt: Date?
    var from: Double
    var stop: Double
    var battery: Bool
    var about: Bool
    var manual: Bool
  }

  var run: String
  var name: String
  var symbol: String
  var color: String
  var room: String
  var roomSymbol: String
  var roomColor: String
}

/// One charge, as the app sends it (src/cards.ts). Times are ms since 1970; endAt 0 = none.
struct ChargeCard: Codable {
  var run: String
  var name: String
  var symbol: String
  var color: String
  var room: String
  var roomSymbol: String
  var roomColor: String
  var startAt: Double
  var endAt: Double
  var from: Double
  var stop: Double
  var battery: Bool
  var about: Bool
  var manual: Bool
}

/// The charging cards on the Lock Screen and in the Dynamic Island. No server: each card knows when it
/// ends, so iOS counts down and turns it to "done" by itself.
@available(iOS 16.2, *)
final class ChargeCards {
  static let shared = ChargeCards()
  private let store = UserDefaults(suiteName: "group.com.brianmangaru.den") ?? .standard
  private let shownKey = "den.cards"
  private var last: Task<Void, Never>?

  /// Makes the Lock Screen match these charges, one call after the other. Call it on the main queue.
  func show(_ json: String) {
    guard let data = json.data(using: .utf8), let cards = try? JSONDecoder().decode([ChargeCard].self, from: data) else { return }
    let before = last
    last = Task { [weak self] in
      await before?.value
      await self?.match(cards)
    }
  }

  private func match(_ cards: [ChargeCard]) async {
    var live = Set<String>()
    for activity in Activity<ChargeActivityAttributes>.activities {
      guard activity.activityState == .active || activity.activityState == .stale else { continue }
      let run = activity.attributes.run
      guard let card = cards.first(where: { $0.run == run }), !live.contains(run) else {
        // Stopped, finished or replaced.
        await activity.end(nil, dismissalPolicy: .immediate)
        continue
      }
      live.insert(run)
      let next = state(card)
      if activity.content.state != next { await activity.update(ActivityContent(state: next, staleDate: next.endAt)) }
    }

    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    // Swiped one away? It stays away.
    var shown = store.stringArray(forKey: shownKey) ?? []
    for card in cards where !live.contains(card.run) && !shown.contains(card.run) {
      let attributes = ChargeActivityAttributes(run: card.run, name: card.name, symbol: card.symbol, color: card.color, room: card.room, roomSymbol: card.roomSymbol, roomColor: card.roomColor)
      let first = state(card)
      do {
        _ = try Activity.request(attributes: attributes, content: ActivityContent(state: first, staleDate: first.endAt), pushType: nil)
        shown.append(card.run)
      } catch {
        // iOS only allows it while Den is open. The app asks again next time it is.
      }
    }
    store.set(Array(shown.suffix(20)), forKey: shownKey)
  }

  private func state(_ card: ChargeCard) -> ChargeActivityAttributes.ContentState {
    let end: Date? = card.endAt > 0 ? Date(timeIntervalSince1970: card.endAt / 1000) : nil
    return ChargeActivityAttributes.ContentState(startAt: Date(timeIntervalSince1970: card.startAt / 1000), endAt: end, from: card.from, stop: card.stop, battery: card.battery, about: card.about, manual: card.manual)
  }
}
