// Built into both Den and its widget. The charging card's data.

import ActivityKit
import Foundation

/// Same shape as ChargeActivityAttributes in modules/den-home/ios/ChargeCards.swift.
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
