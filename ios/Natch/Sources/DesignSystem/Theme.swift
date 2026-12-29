import SwiftUI

// MARK: - Color helpers

extension UIColor {
    convenience init(hex: String) {
        let sanitized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: "#", with: "")
        var value: UInt64 = 0
        Scanner(string: sanitized).scanHexInt64(&value)
        let r = CGFloat((value >> 16) & 0xFF) / 255.0
        let g = CGFloat((value >> 8) & 0xFF) / 255.0
        let b = CGFloat(value & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b, alpha: 1.0)
    }
}

extension Color {
    /// Create a color from a hex string like "#4F46E5".
    init(hex: String) {
        self.init(uiColor: UIColor(hex: hex))
    }

    /// An adaptive color that switches between light and dark appearance,
    /// built from hex strings via a dynamic `UIColor` provider (public API).
    static func nAdaptive(lightHex: String, darkHex: String) -> Color {
        Color(uiColor: UIColor { traitCollection in
            traitCollection.userInterfaceStyle == .dark
                ? UIColor(hex: darkHex)
                : UIColor(hex: lightHex)
        })
    }
}

// MARK: - Natch semantic colors
//
// Names are deliberately chosen to NOT collide with SwiftUI's built-in Color
// members (`.primary`, `.secondary`, `.accentColor`, system colors, …). The
// brand color is `.brand` (indigo) with an amber `.accent`.

extension Color {
    // Brand
    static let brand = Color.nAdaptive(lightHex: "#4F46E5", darkHex: "#818CF8")
    static let brandHover = Color.nAdaptive(lightHex: "#4338CA", darkHex: "#A5B4FC")
    static let brandLight = Color.nAdaptive(lightHex: "#EEF2FF", darkHex: "#1E1B4B")
    static let brandDark = Color(hex: "#312E81")

    // Accent (amber)
    static let accent = Color(hex: "#F59E0B")
    static let accentHover = Color(hex: "#D97706")
    static let accentLight = Color.nAdaptive(lightHex: "#FFFBEB", darkHex: "#422006")

    // Status
    static let success = Color(hex: "#059669")
    static let successLight = Color.nAdaptive(lightHex: "#ECFDF5", darkHex: "#064E3B")
    static let warning = Color(hex: "#D97706")
    static let warningLight = Color.nAdaptive(lightHex: "#FFFBEB", darkHex: "#422006")
    static let error = Color(hex: "#DC2626")
    static let errorLight = Color.nAdaptive(lightHex: "#FEF2F2", darkHex: "#450A0A")
    static let info = Color(hex: "#0284C7")
    static let infoLight = Color.nAdaptive(lightHex: "#F0F9FF", darkHex: "#082F49")

    // Surfaces
    static let background = Color.nAdaptive(lightHex: "#F8FAFC", darkHex: "#0F172A")
    static let surface = Color.nAdaptive(lightHex: "#FFFFFF", darkHex: "#1E293B")
    static let surfaceElevated = Color.nAdaptive(lightHex: "#FFFFFF", darkHex: "#273449")
    static let surfaceHover = Color.nAdaptive(lightHex: "#F1F5F9", darkHex: "#334155")
    static let border = Color.nAdaptive(lightHex: "#E2E8F0", darkHex: "#334155")
    static let borderStrong = Color.nAdaptive(lightHex: "#CBD5E1", darkHex: "#475569")

    // Text
    static let textPrimary = Color.nAdaptive(lightHex: "#0F172A", darkHex: "#F8FAFC")
    static let textSecondary = Color.nAdaptive(lightHex: "#475569", darkHex: "#CBD5E1")
    static let textTertiary = Color.nAdaptive(lightHex: "#94A3B8", darkHex: "#94A3B8")
    static let textInverse = Color.white
    static let textLink = Color.brand
}

// MARK: - Spacing (4pt base unit)

enum Spacing {
    static let xs: CGFloat = 4
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let xl: CGFloat = 20
    static let xxl: CGFloat = 24
    static let xxxl: CGFloat = 32
    static let huge: CGFloat = 40
    static let massive: CGFloat = 48

    static let screenPadding: CGFloat = lg
    static let cardPadding: CGFloat = lg
    static let cardPaddingCompact: CGFloat = md
}

// MARK: - Corner radius

enum CornerRadius {
    static let xs: CGFloat = 4
    static let sm: CGFloat = 8
    static let md: CGFloat = 12
    static let lg: CGFloat = 16
    static let xl: CGFloat = 24
    static let full: CGFloat = 9999
}

// MARK: - Elevation

enum Elevation {
    static let level1 = Color.black.opacity(0.05)
    static let level2 = Color.black.opacity(0.07)
    static let level3 = Color.black.opacity(0.10)
    static let level4 = Color.black.opacity(0.15)
}

extension View {
    func nElevation1() -> some View { shadow(color: Elevation.level1, radius: 2, x: 0, y: 1) }
    func nElevation2() -> some View { shadow(color: Elevation.level2, radius: 6, x: 0, y: 4) }
    func nElevation3() -> some View { shadow(color: Elevation.level3, radius: 15, x: 0, y: 10) }

    /// Clip to a rounded rectangle (non-conflicting alternative to the
    /// deprecated `.cornerRadius(_:)`).
    func nClip(_ radius: CGFloat, corners: UIRectCorner = .allCorners) -> some View {
        clipShape(RoundedCorners(radius: radius, corners: corners))
    }

    func nCard() -> some View {
        background(Color.surface)
            .nClip(CornerRadius.md)
            .nElevation1()
    }
}

struct RoundedCorners: Shape {
    var radius: CGFloat
    var corners: UIRectCorner

    func path(in rect: CGRect) -> Path {
        let path = UIBezierPath(
            roundedRect: rect,
            byRoundingCorners: corners,
            cornerRadii: CGSize(width: radius, height: radius)
        )
        return Path(path.cgPath)
    }
}

// MARK: - Typography

extension Font {
    static let nLargeTitle = Font.system(.largeTitle, design: .default).weight(.bold)
    static let nTitle1 = Font.system(.title, design: .default).weight(.bold)
    static let nTitle2 = Font.system(.title2, design: .default).weight(.bold)
    static let nTitle3 = Font.system(.title3, design: .default).weight(.semibold)
    static let nHeadline = Font.system(.headline, design: .default).weight(.semibold)
    static let nBody = Font.system(.body, design: .default)
    static let nCallout = Font.system(.callout, design: .default)
    static let nSubheadline = Font.system(.subheadline, design: .default)
    static let nFootnote = Font.system(.footnote, design: .default)
    static let nCaption1 = Font.system(.caption, design: .default)
    static let nCaption2 = Font.system(.caption2, design: .default)
}

// Typography shorthands used throughout the app:
//     Text("…").nTitle1.nBold-ish styling via .fontWeight
// These are *properties* (not methods) so call sites read `.nBody`, and they
// pair with the `Font.nBody`-style statics above (`.font(.nBody)`).
extension View {
    @ViewBuilder var nLargeTitle: some View { font(.nLargeTitle) }
    @ViewBuilder var nTitle1: some View { font(.nTitle1) }
    @ViewBuilder var nTitle2: some View { font(.nTitle2) }
    @ViewBuilder var nTitle3: some View { font(.nTitle3) }
    @ViewBuilder var nHeadline: some View { font(.nHeadline) }
    @ViewBuilder var nBody: some View { font(.nBody) }
    @ViewBuilder var nCallout: some View { font(.nCallout) }
    @ViewBuilder var nSubheadline: some View { font(.nSubheadline) }
    @ViewBuilder var nFootnote: some View { font(.nFootnote) }
    @ViewBuilder var nCaption1: some View { font(.nCaption1) }
    @ViewBuilder var nCaption2: some View { font(.nCaption2) }
}

// MARK: - SF Symbol helper

extension Image {
    /// An SF Symbol with a consistent size and accessibility label.
    static func nSymbol(_ name: String, size: CGFloat = 20, weight: Font.Weight = .regular) -> some View {
        Image(systemName: name)
            .font(.system(size: size, weight: weight))
    }
}