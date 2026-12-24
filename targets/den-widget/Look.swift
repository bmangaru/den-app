import SwiftUI

/// "#5AA9FF" → a color.
func color(_ hex: String) -> Color {
  var value: UInt64 = 0
  Scanner(string: hex.replacingOccurrences(of: "#", with: "")).scanHexInt64(&value)
  return Color(red: Double((value >> 16) & 0xFF) / 255, green: Double((value >> 8) & 0xFF) / 255, blue: Double(value & 0xFF) / 255)
}

/// "3:57"
func clockText(_ date: Date) -> String {
  let f = DateFormatter()
  f.dateFormat = "h:mm"
  return f.string(from: date)
}

/// A symbol on a colored circle.
struct Badge: View {
  let symbol: String
  let fill: Color
  var ink: Color = color("#0E1116")
  let size: CGFloat

  var body: some View {
    ZStack {
      Circle().fill(fill)
      Image(systemName: symbol)
        .font(.system(size: size * 0.45, weight: .medium))
        .foregroundStyle(ink)
    }
    .frame(width: size, height: size)
  }
}
