import AppIntents
import SwiftUI
import WidgetKit

struct LightsEntry: TimelineEntry {
  let date: Date
  let data: LightsData
}

struct LightsProvider: TimelineProvider {
  /// For the widget gallery, before Den has filled it in.
  private static let sample = LightsData(
    tiles: [
      LightsData.Tile(id: "1", name: "Desk", symbol: "lamp.desk", color: "#FFB86B", deep: "#3A2A17", ids: ["1", "2", "3"], lit: [true, true, true], paints: ["#5A92F0", "#F0605A", "#E3F05A"]),
      LightsData.Tile(id: "2", name: "Shelf", symbol: "books.vertical", color: "#FFB86B", deep: "#3A2A17", ids: ["4", "5"], lit: [true, true], paints: ["#F05A5A", "#5AF0E3"]),
      LightsData.Tile(id: "3", name: "Floor lamp", symbol: "lamp.floor", color: "#FFB86B", deep: "#3A2A17", ids: ["6"], lit: [false], paints: ["#FFC27A"]),
    ],
    all: ["1"]
  )

  func placeholder(in context: Context) -> LightsEntry {
    LightsEntry(date: Date(), data: Self.sample)
  }

  func getSnapshot(in context: Context, completion: @escaping (LightsEntry) -> Void) {
    let data = LightsData.load()
    completion(LightsEntry(date: Date(), data: context.isPreview && data.tiles.isEmpty ? Self.sample : data))
  }

  /// Den and the buttons refresh it. The widget can't ask Apple Home itself.
  func getTimeline(in context: Context, completion: @escaping (Timeline<LightsEntry>) -> Void) {
    completion(Timeline(entries: [LightsEntry(date: Date(), data: .load())], policy: .never))
  }
}

/// Your lights: the power button switches one, its name opens it in Den.
struct LightsWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: lightsWidgetKind, provider: LightsProvider()) { entry in
      LightsWidgetView(data: entry.data)
        .containerBackground(for: .widget) { color("#0E1116") }
    }
    .configurationDisplayName("Lights")
    .description("Turn your lights on and off.")
    .supportedFamilies([.systemMedium])
    .contentMarginsDisabled()
  }
}

struct LightsWidgetView: View {
  let data: LightsData

  var body: some View {
    let tiles = Array(data.tiles.prefix(5))
    if tiles.isEmpty {
      Text("Open Den once to see your lights here")
        .font(.system(size: 15))
        .foregroundStyle(color("#9AA4B2"))
        .padding()
    } else {
      // All off takes the place after the last light.
      let rows = tiles.count / 2 + 1
      VStack(spacing: 6) {
        ForEach(0..<rows, id: \.self) { row in
          HStack(spacing: 6) {
            cell(tiles, row * 2)
            cell(tiles, row * 2 + 1)
          }
        }
      }
      .padding(10)
    }
  }

  @ViewBuilder
  private func cell(_ tiles: [LightsData.Tile], _ i: Int) -> some View {
    if i < tiles.count {
      LightCell(tile: tiles[i])
    } else if i == tiles.count {
      AllOffCell(lit: tiles.contains(where: { $0.on }))
    } else {
      Color.clear.frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }
}

private struct LightCell: View {
  let tile: LightsData.Tile

  private var url: URL {
    let id = tile.id.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? ""
    return URL(string: "den://light?tile=\(id)") ?? URL(string: "den://charge")!
  }

  var body: some View {
    HStack(spacing: 0) {
      Link(destination: url) {
        HStack(spacing: 7) {
          LightIcon(tile: tile)
          Text(tile.name)
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(color("#F2F4F7"))
            .lineLimit(1)
            .minimumScaleFactor(0.75)
          Spacer(minLength: 0)
        }
        .padding(.leading, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
      }
      Button(intent: SwitchLightIntent(tile: tile.id)) {
        Badge(symbol: "power", fill: color(tile.on ? tile.color : "#3A424E"), ink: color(tile.on ? "#0E1116" : "#C6CDD7"), size: 28)
          .frame(width: 44)
          .frame(maxHeight: .infinity)
          .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel("\(tile.name) \(tile.on ? "off" : "on")")
    }
    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(color(tile.on ? tile.deep : "#262C36")))
  }
}

private struct AllOffCell: View {
  let lit: Bool

  var body: some View {
    let ink = color(lit ? "#0E1116" : "#9AA4B2")
    Button(intent: SwitchLightIntent(tile: "")) {
      HStack(spacing: 7) {
        Image(systemName: "power").font(.system(size: 14, weight: .bold)).frame(width: 28)
        Text("All off").font(.system(size: 13, weight: .bold))
        Spacer(minLength: 0)
      }
      .foregroundStyle(ink)
      .padding(.leading, 8)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(color(lit ? "#FFB86B" : "#262C36")))
    }
    .buttonStyle(.plain)
  }
}

/// The tile's symbol on the colors its lights show, one slice each. A light that's off is a dark slice.
private struct LightIcon: View {
  let tile: LightsData.Tile

  var body: some View {
    let n = tile.lit.count
    ZStack {
      if tile.on {
        ForEach(0..<n, id: \.self) { i in
          Slice(from: Double(i) / Double(n), to: Double(i + 1) / Double(n))
            .fill(color(tile.lit[i] && i < tile.paints.count ? tile.paints[i] : "#454E5C"))
        }
      } else {
        Circle().fill(color("#3A424E"))
      }
      Image(systemName: tile.symbol)
        .font(.system(size: 13, weight: .medium))
        .foregroundStyle(color(tile.on ? "#0E1116" : "#C6CDD7"))
    }
    .frame(width: 28, height: 28)
    .clipShape(Circle())
  }
}

private struct Slice: Shape {
  let from: Double
  let to: Double

  func path(in rect: CGRect) -> Path {
    var path = Path()
    let center = CGPoint(x: rect.midX, y: rect.midY)
    path.move(to: center)
    path.addArc(center: center, radius: rect.width / 2, startAngle: .degrees(from * 360 - 90), endAngle: .degrees(to * 360 - 90), clockwise: false)
    path.closeSubpath()
    return path
  }
}
