import SwiftUI

/// Status badge
struct StatusBadge: View {
    let text: String
    let style: Style
    var icon: String? = nil
    
    enum Style {
        case verified, pending, suspended, featured, new, info, success, warning, error
        
        var backgroundColor: Color {
            switch self {
            case .verified: return .successLight
            case .pending: return .warningLight
            case .suspended: return .errorLight
            case .featured: return .primaryLight
            case .new: return .accent.opacity(0.15)
            case .info: return .primaryLight
            case .success: return .successLight
            case .warning: return .warningLight
            case .error: return .errorLight
            }
        }
        
        var foregroundColor: Color {
            switch self {
            case .verified: return .success
            case .pending: return .warning
            case .suspended: return .error
            case .featured: return .primary
            case .new: return .accent
            case .info: return .primary
            case .success: return .success
            case .warning: return .warning
            case .error: return .error
            }
        }
        
        var defaultIcon: String {
            switch self {
            case .verified: return AppIcon.verified
            case .pending: return AppIcon.pending
            case .suspended: return AppIcon.suspended
            case .featured: return AppIcon.featured
            case .new: return AppIcon.new
            case .info: return "info.circle.fill"
            case .success: return "checkmark.circle.fill"
            case .warning: return "exclamationmark.triangle.fill"
            case .error: return "xmark.circle.fill"
            }
        }
    }
    
    var body: some View {
        HStack(spacing: Spacing.xs) {
            if let icon = icon {
                Image.system(icon, size: IconSize.xs)
            } else {
                Image.system(style.defaultIcon, size: IconSize.xs)
            }
            Text(text)
                .font(.nCaption2)
                .fontWeight(.semibold)
        }
        .foregroundColor(style.foregroundColor)
        .padding(.horizontal, Spacing.sm)
        .padding(.vertical, Spacing.xs)
        .background(style.backgroundColor)
        .cornerRadius(CornerRadius.full)
    }
}

/// Pill badge - smaller, no icon
struct PillBadge: View {
    let text: String
    var color: Color = .primary
    var backgroundColor: Color? = nil
    
    var body: some View {
        Text(text)
            .font(.nCaption2)
            .fontWeight(.medium)
            .foregroundColor(color)
            .padding(.horizontal, Spacing.sm)
            .padding(.vertical, Spacing.xs)
            .background(backgroundColor ?? color.opacity(0.1))
            .cornerRadius(CornerRadius.full)
    }
}

/// Category pill
struct CategoryPill: View {
    let title: String
    var isSelected = false
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.nCaption1)
                .fontWeight(.medium)
                .foregroundColor(isSelected ? .textInverse : .primary)
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(isSelected ? Color.primary : Color.primaryLight)
                .cornerRadius(CornerRadius.full)
        }
        .buttonStyle(PlainButtonStyle())
        .animation(.easeInOut(duration: 0.15), value: isSelected)
    }
}

/// Price badge
struct PriceBadge: View {
    let amount: Int // XOF
    let unit: String? // "par heure", "à partir de"
    var size: Size = .medium
    
    enum Size {
        case small, medium, large
        
        var font: Font {
            switch self {
            case .small: return .nHeadline
            case .medium: return .nTitle3
            case .large: return .nTitle2
            }
        }
        
        var unitFont: Font {
            switch self {
            case .small: return .nCaption1
            case .medium: return .nSubheadline
            case .large: return .nCallout
            }
        }
    }
    
    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            Text(amount.formattedXOF())
                .font(size.font)
                .fontWeight(.semibold)
                .foregroundColor(.textPrimary)
            
            if let unit = unit {
                Text(unit)
                    .font(size.unitFont)
                    .foregroundColor(.textTertiary)
            }
        }
    }
}

extension Int {
    func formattedXOF() -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = "XOF"
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.maximumFractionDigits = 0
        return formatter.string(from: NSNumber(value: self)) ?? "\(self) FCFA"
    }
}