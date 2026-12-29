import SwiftUI

// MARK: - Button

enum NatchButtonKind {
    case primary
    case secondary
    case destructive
    case ghost
}

struct NatchButtonStyle: ButtonStyle {
    let kind: NatchButtonKind

    func makeBody(configuration: Configuration) -> some View {
        let background: Color
        let foreground: Color
        switch kind {
        case .primary:
            background = configuration.isPressed ? .brandHover : .brand
            foreground = .textInverse
        case .secondary:
            background = configuration.isPressed ? .surfaceHover : .surface
            foreground = .textPrimary
        case .destructive:
            background = configuration.isPressed ? .errorLight : .error
            foreground = .textInverse
        case .ghost:
            background = configuration.isPressed ? .surfaceHover : .clear
            foreground = .brand
        }
        return configuration.label
            .font(.nHeadline)
            .foregroundColor(foreground)
            .frame(maxWidth: .infinity)
            .padding(.vertical, Spacing.md)
            .padding(.horizontal, Spacing.lg)
            .background(background)
            .clipShape(RoundedRectangle(cornerRadius: CornerRadius.sm))
            .overlay(
                kind == .secondary
                    ? RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1)
                    : nil
            )
            .opacity(configuration.isPressed ? 0.85 : 1.0)
    }
}

struct NatchButton: View {
    let title: String
    var systemImage: String?
    var kind: NatchButtonKind = .primary
    var isLoading: Bool = false
    var isDisabled: Bool = false
    let action: () -> Void

    init(
        _ title: String,
        systemImage: String? = nil,
        style: NatchButtonKind = .primary,
        isLoading: Bool = false,
        isDisabled: Bool = false,
        action: @escaping () -> Void
    ) {
        self.title = title
        self.systemImage = systemImage
        self.kind = style
        self.isLoading = isLoading
        self.isDisabled = isDisabled
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: Spacing.sm) {
                if isLoading {
                    ProgressView().tint(kind == .primary || kind == .destructive ? .textInverse : .brand)
                } else if let systemImage {
                    Image.nSymbol(systemImage, size: 16)
                }
                Text(title)
            }
        }
        .buttonStyle(NatchButtonStyle(kind: kind))
        .disabled(isDisabled || isLoading)
        .opacity(isDisabled ? 0.5 : 1.0)
        .accessibilityLabel(title)
        .accessibilityAddTraits(.isButton)
    }
}

// MARK: - Card

struct NatchCard<Content: View>: View {
    var padding: CGFloat = Spacing.cardPadding
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            content
        }
        .padding(padding)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }
}

// MARK: - Badge

enum BadgeTone {
    case neutral, brand, success, warning, error, info

    var background: Color {
        switch self {
        case .neutral: return .surfaceHover
        case .brand: return .brandLight
        case .success: return .successLight
        case .warning: return .warningLight
        case .error: return .errorLight
        case .info: return .infoLight
        }
    }

    var foreground: Color {
        switch self {
        case .neutral: return .textSecondary
        case .brand: return .brand
        case .success: return .success
        case .warning: return .warning
        case .error: return .error
        case .info: return .info
        }
    }
}

struct NatchBadge: View {
    let text: String
    var tone: BadgeTone = .neutral
    var systemImage: String?

    var body: some View {
        HStack(spacing: 4) {
            if let systemImage {
                Image.nSymbol(systemImage, size: 11)
            }
            Text(text)
                .font(.nCaption2)
                .fontWeight(.semibold)
        }
        .foregroundColor(tone.foreground)
        .padding(.horizontal, Spacing.sm)
        .padding(.vertical, 4)
        .background(tone.background)
        .clipShape(Capsule())
        .accessibilityLabel(text)
    }
}

// MARK: - Status badge mappings

extension BookingStatus {
    var badgeTone: BadgeTone {
        switch self {
        case .pending, .accepted: return .warning
        case .confirmed: return .brand
        case .inProgress: return .info
        case .completed: return .success
        case .cancelled, .rejected, .refunded: return .neutral
        case .disputed: return .error
        }
    }
    var badgeLabel: String { displayName }
}

extension PaymentStatus {
    var badgeTone: BadgeTone {
        switch self {
        case .created, .pending: return .warning
        case .succeeded: return .success
        case .failed, .cancelled: return .error
        case .refunded, .partiallyRefunded: return .info
        }
    }
    var badgeLabel: String { displayName }
}

extension PayoutStatus {
    var badgeTone: BadgeTone {
        switch self {
        case .pending, .processing: return .warning
        case .paid: return .success
        case .failed, .cancelled: return .error
        }
    }
    var badgeLabel: String { displayName }
}

extension VerificationStatus {
    var badgeTone: BadgeTone {
        switch self {
        case .unverified: return .neutral
        case .pendingVerification: return .warning
        case .verified: return .success
        case .suspended: return .error
        }
    }
    var badgeLabel: String { displayName }
}

extension RefundStatus {
    var badgeTone: BadgeTone {
        switch self {
        case .pending, .processing: return .warning
        case .succeeded: return .success
        case .failed: return .error
        }
    }
    var badgeLabel: String { displayName }
}

/// Type-erased status badge. Works for any status enum conforming to
/// `BadgeStatusProviding` (BookingStatus, PaymentStatus, PayoutStatus, …).
struct AnyStatusBadge: View {
    let label: String
    let tone: BadgeTone

    init<T>(_ status: T) where T: BadgeStatusProviding {
        label = status.nBadgeLabel
        tone = status.nBadgeTone
    }

    var body: some View {
        NatchBadge(text: label, tone: tone)
    }
}

protocol BadgeStatusProviding {
    var nBadgeLabel: String { get }
    var nBadgeTone: BadgeTone { get }
}

extension BookingStatus: BadgeStatusProviding {
    var nBadgeLabel: String { badgeLabel }
    var nBadgeTone: BadgeTone { badgeTone }
}
extension PaymentStatus: BadgeStatusProviding {
    var nBadgeLabel: String { badgeLabel }
    var nBadgeTone: BadgeTone { badgeTone }
}
extension PayoutStatus: BadgeStatusProviding {
    var nBadgeLabel: String { badgeLabel }
    var nBadgeTone: BadgeTone { badgeTone }
}
extension VerificationStatus: BadgeStatusProviding {
    var nBadgeLabel: String { badgeLabel }
    var nBadgeTone: BadgeTone { badgeTone }
}
extension RefundStatus: BadgeStatusProviding {
    var nBadgeLabel: String { badgeLabel }
    var nBadgeTone: BadgeTone { badgeTone }
}

// MARK: - Text fields

struct NatchTextField: View {
    let title: String
    @Binding var text: String
    var placeholder: String?
    var keyboard: UIKeyboardType = .default
    var error: String?
    var secure: Bool = false
    var autocapitalization: TextInputAutocapitalization = .sentences

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            Text(title)
                .nFootnote
                .fontWeight(.medium)
                .foregroundColor(.textSecondary)
            Group {
                if secure {
                    SecureField(placeholder ?? "", text: $text)
                } else {
                    TextField(placeholder ?? "", text: $text)
                        .keyboardType(keyboard)
                        .textInputAutocapitalization(autocapitalization)
                        .autocorrectionDisabled(true)
                }
            }
            .font(.nBody)
            .padding(.horizontal, Spacing.md)
            .padding(.vertical, Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.sm)
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .stroke(error == nil ? Color.border : Color.error, lineWidth: 1)
            )
            if let error {
                Text(error)
                    .nCaption1
                    .foregroundColor(.error)
            }
        }
    }
}

// MARK: - Avatar

struct NatchAvatar: View {
    var imageURL: URL?
    var initials: String
    var size: CGFloat = 44

    var body: some View {
        Group {
            if let imageURL {
                AsyncImage(url: imageURL) { phase in
                    switch phase {
                    case .success(let image):
                        image.resizable().scaledToFill()
                    default:
                        initialsCircle
                    }
                }
            } else {
                initialsCircle
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    private var initialsCircle: some View {
        ZStack {
            Circle().fill(Color.brandLight)
            Text(initials)
                .font(.system(size: size * 0.38, weight: .semibold))
                .foregroundColor(.brand)
        }
    }
}

// MARK: - Section header

struct NatchSectionHeader: View {
    let title: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        HStack {
            Text(title)
                .nTitle3
                .foregroundColor(.textPrimary)
            Spacer()
            if let actionTitle, let action {
                Button(action: action) {
                    Text(actionTitle)
                        .nFootnote
                        .fontWeight(.semibold)
                        .foregroundColor(.brand)
                }
            }
        }
    }
}

// MARK: - Rating

struct RatingStars: View {
    let rating: Double
    var size: CGFloat = 14
    var showValue: Bool = false

    var body: some View {
        HStack(spacing: 2) {
            ForEach(1...5, id: \.self) { index in
                Image.nSymbol(
                    Double(index) <= rating ? "star.fill" : "star",
                    size: size
                )
                .foregroundColor(.accent)
            }
            if showValue {
                Text(String(format: "%.1f", rating))
                    .nFootnote
                    .foregroundColor(.textSecondary)
                    .padding(.leading, 4)
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Note \(String(format: "%.1f", rating)) sur 5")
    }
}

struct RatingInput: View {
    @Binding var rating: Int

    var body: some View {
        HStack(spacing: Spacing.sm) {
            ForEach(1...5, id: \.self) { index in
                Button {
                    rating = index
                } label: {
                    Image.nSymbol(index <= rating ? "star.fill" : "star", size: 32)
                        .foregroundColor(index <= rating ? .accent : .textTertiary)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(index) éto\(index > 1 ? "iles" : "")")
            }
        }
    }
}

// MARK: - Price text

struct PriceText: View {
    let amount: Int
    var pricingModel: PricingModel?
    var size: Font = .nTitle3

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                if let pricingModel, let prefix = pricingModel.pricePrefix {
                    Text(prefix)
                        .nCaption1
                        .foregroundColor(.textSecondary)
                }
                Text(amount.formattedXOF())
                    .font(size)
                    .fontWeight(.bold)
                    .foregroundColor(.textPrimary)
            }
            if pricingModel == .hourly {
                Text("/ heure")
                    .nCaption1
                    .foregroundColor(.textSecondary)
            }
        }
    }
}