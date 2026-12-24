import ActivityKit
import SwiftUI
import WidgetKit

private let text = color("#F2F4F7")
private let sub = color("#C7CED8")
private let green = color("#34C759")

/// A charge on the Lock Screen: when it turns off, a bar that fills by itself, and the time left.
/// At the end it turns to "done". Tapping it opens Den.
struct ChargeActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: ChargeActivityAttributes.self) { context in
      LockCard(what: context.attributes, state: context.state, done: isDone(context))
        .padding(16)
        .activityBackgroundTint(color("#0E1116"))
        .activitySystemActionForegroundColor(text)
    } dynamicIsland: { context in
      let what = context.attributes
      let done = isDone(context)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Badge(symbol: done ? "checkmark" : what.symbol, fill: done ? green : color(what.color), size: 40)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if !done {
            VStack(alignment: .trailing, spacing: 1) {
              Text(offText(context.state, short: true))
                .font(.system(size: 22, weight: .bold))
                .foregroundStyle(text)
              TimeLeft(state: context.state)
            }
            .lineLimit(1)
          }
        }
        DynamicIslandExpandedRegion(.center) {
          VStack(alignment: .leading, spacing: 1) {
            Text(what.name)
              .font(.system(size: 16, weight: .semibold))
              .foregroundStyle(text)
            if done {
              Text(doneText(what, context.state)).font(.system(size: 14)).foregroundStyle(sub)
            } else {
              Room(what: what)
            }
          }
          .lineLimit(1)
          .minimumScaleFactor(0.8)
          .frame(maxWidth: .infinity, alignment: .leading)
        }
        DynamicIslandExpandedRegion(.bottom) {
          if !done { ChargeBar(state: context.state).padding(.top, 6) }
        }
      } compactLeading: {
        Image(systemName: what.symbol)
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(color(what.color))
      } compactTrailing: {
        if done {
          Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(green)
        } else {
          Text(offText(context.state, short: true))
            .font(.system(size: 14, weight: .bold))
            .monospacedDigit()
            .foregroundStyle(green)
        }
      } minimal: {
        Image(systemName: done ? "checkmark" : what.symbol)
          .font(.system(size: 13, weight: .bold))
          .foregroundStyle(done ? green : color(what.color))
      }
    }
  }
}

private func isDone(_ context: ActivityViewContext<ChargeActivityAttributes>) -> Bool {
  guard let end = context.state.endAt else { return false }
  return context.isStale || end <= Date()
}

/// "Off at 3:57", or just "3:57". "~" = Den's guess. No time yet: "Off at 85%".
private func offText(_ state: ChargeActivityAttributes.ContentState, short: Bool) -> String {
  let at: String
  if let end = state.endAt {
    at = (state.about ? "~" : "") + clockText(end)
  } else {
    at = "\(Int(state.stop))%"
  }
  return short ? at : "Off at \(at)"
}

private func doneText(_ what: ChargeActivityAttributes, _ state: ChargeActivityAttributes.ContentState) -> String {
  if state.manual { return "Turn off \(what.room) yourself" }
  if state.about { return "Should be about \(Int(state.stop))% now" }
  return "\(what.room) should be off now"
}

private struct LockCard: View {
  let what: ChargeActivityAttributes
  let state: ChargeActivityAttributes.ContentState
  let done: Bool

  var body: some View {
    HStack(spacing: 14) {
      Badge(symbol: done ? "checkmark" : what.symbol, fill: done ? green : color(what.color), size: 44)
      if done {
        VStack(alignment: .leading, spacing: 3) {
          Text(state.about ? "\(what.name) is almost done" : "\(what.name) is done")
            .font(.system(size: 20, weight: .bold))
            .foregroundStyle(text)
          Text(doneText(what, state))
            .font(.system(size: 14))
            .foregroundStyle(sub)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        Spacer(minLength: 0)
      } else {
        VStack(alignment: .leading, spacing: 9) {
          HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(what.name)
              .font(.system(size: 16, weight: .semibold))
              .foregroundStyle(text)
              .minimumScaleFactor(0.8)
            Spacer(minLength: 0)
            Text(offText(state, short: false))
              .font(.system(size: 24, weight: .bold))
              .foregroundStyle(text)
              .layoutPriority(1)
          }
          .lineLimit(1)
          ChargeBar(state: state)
          HStack(spacing: 8) {
            Room(what: what)
            Spacer(minLength: 0)
            if state.manual {
              Text("No timer").font(.system(size: 14)).foregroundStyle(color("#FFB86B"))
            } else {
              TimeLeft(state: state)
            }
          }
          .lineLimit(1)
        }
      }
    }
  }
}

private struct Room: View {
  let what: ChargeActivityAttributes

  var body: some View {
    HStack(spacing: 6) {
      Image(systemName: what.roomSymbol).font(.system(size: 13, weight: .medium))
      Text(what.room).font(.system(size: 14, weight: .semibold))
    }
    .foregroundStyle(color(what.roomColor))
  }
}

/// "39:42 left", counted down by iOS.
private struct TimeLeft: View {
  let state: ChargeActivityAttributes.ContentState

  var body: some View {
    if let end = state.endAt {
      HStack(spacing: 4) {
        if state.about { Text("About") }
        Text(timerInterval: min(Date(), end)...end, countsDown: true)
          .monospacedDigit()
          .multilineTextAlignment(.trailing)
          .frame(maxWidth: end.timeIntervalSinceNow >= 3600 ? 58 : 42, alignment: .trailing)
        Text("left")
      }
      .font(.system(size: 14))
      .foregroundStyle(sub)
    } else {
      Text("Learning its speed").font(.system(size: 14)).foregroundStyle(sub)
    }
  }
}

/// The battery, with a line where it stops. iOS moves it: the interval is stretched past both ends, so the
/// bar is at `from` when the charge starts and at `stop` when it's over.
private struct ChargeBar: View {
  let state: ChargeActivityAttributes.ContentState

  private var span: ClosedRange<Date>? {
    guard let end = state.endAt, end > state.startAt, state.stop > state.from else { return nil }
    let whole = end.timeIntervalSince(state.startAt) / ((state.stop - state.from) / 100)
    let zero = state.startAt.addingTimeInterval(-whole * state.from / 100)
    return zero...zero.addingTimeInterval(whole)
  }

  var body: some View {
    GeometryReader { box in
      ZStack(alignment: .leading) {
        Rectangle().fill(color("#3A424E"))
        if let span = span {
          ProgressView(timerInterval: span, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
            .progressViewStyle(.linear)
            .tint(green)
            .scaleEffect(x: 1, y: 4, anchor: .center)
        } else {
          Rectangle().fill(green).frame(width: box.size.width * CGFloat(max(0, min(100, state.from))) / 100)
        }
        if state.battery {
          Rectangle().fill(Color.white).frame(width: 2).offset(x: box.size.width * CGFloat(state.stop) / 100)
        }
      }
    }
    .frame(height: 12)
    .clipShape(Capsule())
  }
}
