import SwiftUI

/// Empty state view
struct EmptyState: View {
    let icon: String
    let title: String
    let message: String
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil
    var illustration: EmptyStateIllustration? = nil
    
    init(
        icon: String,
        title: String,
        message: String,
        actionTitle: String? = nil,
        action: (() -> Void)? = nil,
        illustration: EmptyStateIllustration? = nil
    ) {
        self.icon = icon
        self.title = title
        self.message = message
        self.actionTitle = actionTitle
        self.action = action
        self.illustration = illustration
    }
    
    var body: some View {
        VStack(spacing: Spacing.lg) {
            // Illustration or Icon
            if let illustration = illustration {
                illustration.view
            } else {
                Image.system(icon, size: IconSize.xxl)
                    .foregroundColor(.textTertiary)
                    .padding(Spacing.lg)
                    .background(Color.surfaceHover)
                    .clipShape(Circle())
            }
            
            VStack(spacing: Spacing.sm) {
                Text(title)
                    .font(.nTitle3)
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                
                Text(message)
                    .font(.nBody)
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, Spacing.xxl)
            }
            
            if let actionTitle = actionTitle, let action = action {
                Button(actionTitle, action: action)
                    .primaryButton(size: .regular)
                    .padding(.horizontal, Spacing.xxl)
            }
        }
        .padding(Spacing.huge)
    }
}

/// Predefined empty state illustrations
enum EmptyStateIllustration {
    case search
    case bookings
    case favorites
    case messages
    case services
    case providers
    case offline
    case error
    
    @ViewBuilder
    var view: some View {
        switch self {
        case .search:
            Image.system(AppIcon.emptySearch, size: 80)
                .foregroundColor(.textTertiary)
        case .bookings:
            Image.system(AppIcon.emptyBookings, size: 80)
                .foregroundColor(.textTertiary)
        case .favorites:
            Image.system(AppIcon.emptyFavorites, size: 80)
                .foregroundColor(.textTertiary)
        case .messages:
            Image.system(AppIcon.emptyMessages, size: 80)
                .foregroundColor(.textTertiary)
        case .services:
            Image.system(AppIcon.emptyServices, size: 80)
                .foregroundColor(.textTertiary)
        case .providers:
            Image.system("person.2.slash", size: 80)
                .foregroundColor(.textTertiary)
        case .offline:
            Image.system("wifi.slash", size: 80)
                .foregroundColor(.textTertiary)
        case .error:
            Image.system("exclamationmark.triangle", size: 80)
                .foregroundColor(.error)
        }
    }
}

/// Convenience initializers
extension EmptyState {
    static func noSearchResults(query: String) -> EmptyState {
        EmptyState(
            icon: AppIcon.emptySearch,
            title: "Aucun résultat",
            message: "Aucun service ne correspond à « \(query) »\nEssayez avec d'autres termes"
        )
    }
    
    static func noBookings(isCustomer: Bool = true) -> EmptyState {
        EmptyState(
            illustration: .bookings,
            title: isCustomer ? "Aucune réservation" : "Aucune demande",
            message: isCustomer
                ? "Vos réservations apparaîtront ici"
                : "Les demandes de service apparaîtront ici",
            actionTitle: isCustomer ? "Explorer les services" : nil,
            action: isCustomer ? {} : nil
        )
    }
    
    static func noFavorites() -> EmptyState {
        EmptyState(
            illustration: .favorites,
            title: "Aucun favori",
            message: "Appuyez sur le cœur pour ajouter un service ou un prestataire à vos favoris"
        )
    }
    
    static func noMessages() -> EmptyState {
        EmptyState(
            illustration: .messages,
            title: "Aucun message",
            message: "Vos conversations avec les prestataires apparaîtront ici"
        )
    }
    
    static func noServicesInCategory() -> EmptyState {
        EmptyState(
            illustration: .services,
            title: "Aucun service disponible",
            message: "Aucun prestataire ne propose de service dans cette catégorie pour le moment"
        )
    }
    
    static func offline() -> EmptyState {
        EmptyState(
            illustration: .offline,
            title: "Hors ligne",
            message: "Vérifiez votre connexion internet pour accéder au marketplace"
        )
    }
    
    static func error(message: String = "Une erreur est survenue", retry: @escaping () -> Void) -> EmptyState {
        EmptyState(
            illustration: .error,
            title: "Erreur",
            message: message,
            actionTitle: "Réessayer",
            action: retry
        )
    }
}