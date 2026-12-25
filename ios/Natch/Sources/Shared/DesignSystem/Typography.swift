import SwiftUI

// MARK: - Dynamic Type Support

enum DynamicTypeSize {
    case largeTitle
    case title
    case title2
    case title3
    case headline
    case body
    case callout
    case subheadline
    case footnote
    case caption
    case caption2

    var font: Font {
        switch self {
        case .largeTitle: return .largeTitle
        case .title: return .title
        case .title2: return .title2
        case .title3: return .title3
        case .headline: return .headline
        case .body: return .body
        case .callout: return .callout
        case .subheadline: return .subheadline
        case .footnote: return .footnote
        case .caption: return .caption
        case .caption2: return .caption2
        }
    }
}

// MARK: - Font Extensions

extension Font {
    // MARK: - Display

    /// Large title - Screen titles (34pt, Bold)
    static let nLargeTitle = Font.system(.largeTitle, design: .default).weight(.bold)

    /// Title 1 - Section headers (28pt, Bold)
    static let nTitle1 = Font.system(.title, design: .default).weight(.bold)

    /// Title 2 - Subsections (22pt, Bold)
    static let nTitle2 = Font.system(.title2, design: .default).weight(.bold)

    /// Title 3 - Card titles (20pt, Semibold)
    static let nTitle3 = Font.system(.title3, design: .default).weight(.semibold)

    // MARK: - Body

    /// Headline - Emphasized body (17pt, Semibold)
    static let nHeadline = Font.system(.headline, design: .default).weight(.semibold)

    /// Body - Primary body text (17pt, Regular)
    static let nBody = Font.system(.body, design: .default)

    /// Callout - Secondary body (16pt, Regular)
    static let nCallout = Font.system(.callout, design: .default)

    /// Subheadline - Tertiary body (15pt, Regular)
    static let nSubheadline = Font.system(.subheadline, design: .default)

    /// Footnote - Metadata, captions (13pt, Regular)
    static let nFootnote = Font.system(.footnote, design: .default)

    /// Caption 1 - Small metadata (12pt, Regular)
    static let nCaption1 = Font.system(.caption, design: .default)

    /// Caption 2 - Tiny labels (11pt, Regular)
    static let nCaption2 = Font.system(.caption2, design: .default)

    // MARK: - Dynamic Type
    static func dynamicType(size: DynamicTypeSize) -> Font {
        return Font.system(size.font, design: .default)
    }
}

// MARK: - Text Style Modifiers

extension View {
    func nLargeTitle() -> some View {
        self.font(.nLargeTitle)
    }

    func nTitle1() -> some View {
        self.font(.nTitle1)
    }

    func nTitle2() -> some View {
        self.font(.nTitle2)
    }

    func nTitle3() -> some View {
        self.font(.nTitle3)
    }

    func nHeadline() -> some View {
        self.font(.nHeadline)
    }

    func nBody() -> some View {
        self.font(.nBody)
    }

    func nCallout() -> some View {
        self.font(.nCallout)
    }

    func nSubheadline() -> some View {
        self.font(.nSubheadline)
    }

    func nFootnote() -> some View {
        self.font(.nFootnote)
    }

    func nCaption1() -> some View {
        self.font(.nCaption1)
    }

    func nCaption2() -> some View {
        self.font(.nCaption2)
    }

    // MARK: - Dynamic Type Modifiers
    func dynamicType(size: DynamicTypeSize) -> some View {
        self.font(.dynamicType(size: size))
    }
}