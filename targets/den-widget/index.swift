import AppIntents
import SwiftUI
import WidgetKit

@main
struct DenWidgetBundle: WidgetBundle {
  var body: some Widget {
    ChargeWidget()
    ChargeControl()
  }
}

// MARK: Control Center

/// A Charge button for Control Center, the Lock Screen or the Action button.
struct ChargeControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "com.brianmangaru.den.charge") {
      ControlWidgetButton(action: OpenChargeIntent()) {
        Label("Charge", systemImage: "bolt.house")
      }
    }
    .displayName("Charge")
    .description("Opens Den on What are you charging?")
  }
}

// MARK: Today View and Home Screen

struct ChargeEntry: TimelineEntry {
  let date: Date
  let data: WidgetData
}

struct ChargeProvider: TimelineProvider {
  func placeholder(in context: Context) -> ChargeEntry {
    ChargeEntry(date: Date(), data: .first)
  }

  func getSnapshot(in context: Context, completion: @escaping (ChargeEntry) -> Void) {
    completion(ChargeEntry(date: Date(), data: .load()))
  }

  /// One look now, and another each time something turns off. Den refreshes it on every change.
  func getTimeline(in context: Context, completion: @escaping (Timeline<ChargeEntry>) -> Void) {
    let data = WidgetData.load()
    let now = Date()
    let ends = (data.charges.map { $0.offAt } + [data.sleepOffAt])
      .map { Date(timeIntervalSince1970: $0 / 1000) }
      .filter { $0 > now }
      .sorted()
    let entries = ([now] + ends).map { ChargeEntry(date: $0, data: data) }
    completion(Timeline(entries: entries, policy: .never))
  }
}

struct ChargeWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "com.brianmangaru.den.widget", provider: ChargeProvider()) { entry in
      ChargeWidgetView(entry: entry)
        .containerBackground(for: .widget) { color("#0E1116") }
    }
    .configurationDisplayName("Charge")
    .description("Start a charge or your sleep routine.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}

/// "#5AA9FF" → a color.
private func color(_ hex: String) -> Color {
  var value: UInt64 = 0
  Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&value)
  return Color(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
}

private struct Cell: Identifiable {
  let id: String
  let name: String
  let symbol: String
  let color: String
  let deep: String
  /// "Off at 3:57", "Charging", or nil.
  let line: String?
  let url: URL
}

struct ChargeWidgetView: View {
  let entry: ChargeEntry

  private func time(_ ms: Double) -> String {
    let f = DateFormatter()
    f.dateFormat = "h:mm"
    return "Off at \(f.string(from: Date(timeIntervalSince1970: ms / 1000)))"
  }

  private var cells: [Cell] {
    let now = entry.date.timeIntervalSince1970 * 1000
    var list: [Cell] = entry.data.tiles.prefix(3).map { t in
      var line: String?
      if let c = entry.data.charges.first(where: { $0.id == t.id && ($0.offAt == 0 || $0.offAt > now) }) {
        line = c.offAt == 0 ? "Charging" : time(c.offAt)
      }
      let id = t.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
      return Cell(id: t.id, name: t.name, symbol: t.symbol, color: t.color, deep: t.deep, line: line, url: URL(string: "den://charge?device=\(id)") ?? URL(string: "den://charge")!)
    }
    let asleep = entry.data.sleepOffAt > now
    list.append(Cell(id: "den.sleep", name: "Sleep", symbol: "moon.stars", color: "#C59BFF", deep: "#2C2140", line: asleep ? time(entry.data.sleepOffAt) : nil, url: URL(string: "den://sleep")!))
    return list
  }

  var body: some View {
    let all = cells
    VStack(spacing: 8) {
      row(Array(all.prefix(2)))
      row(Array(all.dropFirst(2)))
    }
    .padding(10)
  }

  private func row(_ cells: [Cell]) -> some View {
    HStack(spacing: 8) {
      ForEach(cells) { cell in
        Link(destination: cell.url) { CellView(cell: cell) }
      }
    }
  }
}

private struct CellView: View {
  let cell: Cell

  var body: some View {
    HStack(spacing: 8) {
      ZStack {
        Circle().fill(color(cell.color))
        Image(systemName: cell.symbol)
          .font(.system(size: 16, weight: .medium))
          .foregroundStyle(color("#0E1116"))
      }
      .frame(width: 36, height: 36)
      VStack(alignment: .leading, spacing: 1) {
        Text(cell.name)
          .font(.system(size: 14, weight: .semibold))
          .foregroundStyle(color("#F2F4F7"))
        if let line = cell.line {
          Text(line)
            .font(.system(size: 13))
            .foregroundStyle(color(cell.color))
        }
      }
      .lineLimit(1)
      .minimumScaleFactor(0.8)
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 10)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(color(cell.line == nil ? "#262C36" : cell.deep)))
  }
}
