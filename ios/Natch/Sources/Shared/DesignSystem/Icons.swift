import SwiftUI

/// SF Symbols icon sizes
enum IconSize {
    static let xs: CGFloat = 12   // Inline with caption
    static let sm: CGFloat = 16   // Inline with body, button icons
    static let md: CGFloat = 20   // Navigation bar, tab bar
    static let lg: CGFloat = 24   // Section headers, card actions
    static let xl: CGFloat = 32   // Empty states, hero sections
    static let xxl: CGFloat = 48  // Onboarding, splash
}

extension Image {
    /// Create SF Symbol with standard weight
    static func system(_ name: String, size: CGFloat = IconSize.md, weight: Font.Weight = .medium) -> Image {
        Image(systemName: name)
            .font(.system(size: size, weight: weight))
    }
    
    /// Primary action icon
    static func primaryIcon(_ name: String) -> Image {
        Image.system(name, size: IconSize.lg, weight: .semibold)
    }
    
    /// Navigation/tab icon
    static func navIcon(_ name: String) -> Image {
        Image.system(name, size: IconSize.md, weight: .medium)
    }
    
    /// Inline icon with text
    static func inlineIcon(_ name: String) -> Image {
        Image.system(name, size: IconSize.sm, weight: .medium)
    }
    
    /// Small inline icon
    static func smallInlineIcon(_ name: String) -> Image {
        Image.system(name, size: IconSize.xs, weight: .medium)
    }
}

/// Common SF Symbols used in the app
enum AppIcon {
    // Navigation
    static let home = "house.fill"
    static let explore = "magnifyingglass"
    static let bookings = "calendar"
    static let messages = "message.fill"
    static let profile = "person.fill"
    
    // Provider navigation
    static let dashboard = "square.grid.2x2.fill"
    static let services = "briefcase.fill"
    static let calendar = "calendar.badge.clock"
    static let earnings = "banknote.fill"
    
    // Actions
    static let book = "checkmark.circle.fill"
    static let cancel = "xmark.circle.fill"
    static let edit = "pencil"
    static let delete = "trash"
    static let favorite = "heart"
    static let favorited = "heart.fill"
    static let share = "square.and.arrow.up"
    static let filter = "line.3.horizontal.decrease.circle"
    static let search = "magnifyingglass"
    static let location = "location.fill"
    static let phone = "phone.fill"
    static let message = "message.fill"
    
    // Status
    static let verified = "checkmark.seal.fill"
    static let pending = "clock.fill"
    static let suspended = "xmark.seal.fill"
    static let featured = "star.fill"
    static let new = "sparkles"
    
    // Rating
    static let star = "star"
    static let starFill = "star.fill"
    static let starHalf = "star.leadinghalf.filled"
    
    // Time
    static let clock = "clock"
    static let calendar = "calendar"
    static let calendarBadgePlus = "calendar.badge.plus"
    
    // Money
    static let money = "banknote"
    static let moneyFill = "banknote.fill"
    static let creditCard = "creditcard.fill"
    static let wallet = "wallet.pass.fill"
    
    // Settings
    static let settings = "gearshape.fill"
    static let notifications = "bell.fill"
    static let privacy = "lock.fill"
    static let help = "questionmark.circle.fill"
    static let logout = "rectangle.portrait.and.arrow.right"
    
    // Verification
    static let idCard = "person.text.rectangle"
    static let license = "doc.text.fill"
    static let insurance = "shield.fill"
    static let certification = "rosette"
    
    // Empty states
    static let emptySearch = "magnifyingglass"
    static let emptyBookings = "calendar.badge.exclamationmark"
    static let emptyFavorites = "heart"
    static let emptyMessages = "message"
    static let emptyServices = "briefcase"
    
    // Onboarding
    static let onboarding1 = "house.fill"
    static let onboarding2 = "person.2.fill"
    static let onboarding3 = "creditcard.fill"
    
    // System
    static let chevronRight = "chevron.right"
    static let chevronLeft = "chevron.left"
    static let chevronUp = "chevron.up"
    static let chevronDown = "chevron.down"
    static let ellipsis = "ellipsis"
    static let checkmark = "checkmark"
    static let xmark = "xmark"
    static let plus = "plus"
    static let minus = "minus"
}