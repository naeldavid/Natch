import SwiftUI

/// Standard card container
struct Card<Content: View>: View {
    let content: Content
    var padding: CGFloat = Spacing.cardPadding
    var elevation: ElevationLevel = .level2
    var backgroundColor: Color = .surface
    var cornerRadius: CGFloat = CornerRadius.md
    
    enum ElevationLevel {
        case none, level1, level2, level3, level4
    }
    
    init(
        padding: CGFloat = Spacing.cardPadding,
        elevation: ElevationLevel = .level2,
        backgroundColor: Color = .surface,
        cornerRadius: CGFloat = CornerRadius.md,
        @ViewBuilder content: () -> Content
    ) {
        self.padding = padding
        self.elevation = elevation
        self.backgroundColor = backgroundColor
        self.cornerRadius = cornerRadius
        self.content = content()
    }
    
    var body: some View {
        content
            .padding(padding)
            .background(backgroundColor)
            .cornerRadius(cornerRadius)
            .applyElevation(elevation)
    }
}

extension View {
    func applyElevation(_ level: Card.ElevationLevel) -> some View {
        switch level {
        case .none:
            return AnyView(self)
        case .level1:
            return AnyView(self.elevation1())
        case .level2:
            return AnyView(self.elevation2())
        case .level3:
            return AnyView(self.elevation3())
        case .level4:
            return AnyView(self.elevation4())
        }
    }
}

/// Service card for marketplace
struct ServiceCard: View {
    let service: ServiceListItem
    let onTap: () -> Void
    let onFavorite: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            Card(elevation: .level2) {
                VStack(alignment: .leading, spacing: Spacing.md) {
                    // Image
                    ZStack(alignment: .topTrailing) {
                        AsyncImage(url: service.imageUrl) { phase in
                            switch phase {
                            case .success(let image):
                                image
                                    .resizable()
                                    .aspectRatio(16/9, contentMode: .fill)
                            case .failure:
                                placeholderImage
                            case .empty:
                                placeholderImage
                                    .overlay {
                                        ProgressView()
                                            .scaleEffect(0.8)
                                    }
                            @unknown default:
                                placeholderImage
                            }
                        }
                        .frame(height: 120)
                        .clipped()
                        .cornerRadius(CornerRadius.sm, corners: [.topLeft, .topRight])
                        
                        // Favorite button
                        Button(action: onFavorite) {
                            Image.system(
                                service.isFavorite ? AppIcon.favorited : AppIcon.favorite,
                                size: IconSize.lg
                            )
                            .foregroundColor(service.isFavorite ? .error : .textInverse)
                            .padding(Spacing.sm)
                            .background(.ultraThinMaterial)
                            .clipShape(Circle())
                        }
                        .buttonStyle(PlainButtonStyle())
                        .padding(Spacing.sm)
                    }
                    
                    // Content
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        // Category & Verification
                        HStack(spacing: Spacing.sm) {
                            Text(service.categoryName)
                                .font(.nCaption1)
                                .foregroundColor(.primary)
                                .padding(.horizontal, Spacing.sm)
                                .padding(.vertical, Spacing.xs)
                                .background(Color.primaryLight)
                                .cornerRadius(CornerRadius.full)
                            
                            if service.providerVerified {
                                Label("Vérifié", systemImage: AppIcon.verified)
                                    .font(.nCaption2)
                                    .foregroundColor(.success)
                            }
                            
                            Spacer()
                        }
                        
                        // Title
                        Text(service.title)
                            .font(.nTitle3)
                            .foregroundColor(.textPrimary)
                            .lineLimit(2)
                        
                        // Provider
                        HStack(spacing: Spacing.xs) {
                            AsyncImage(url: service.providerAvatarUrl) { phase in
                                if case .success(let image) = phase {
                                    image
                                        .resizable()
                                        .aspectRatio(contentMode: .fill)
                                } else {
                                    Circle().fill(Color.border)
                                }
                            }
                            .frame(width: 24, height: 24)
                            .clipShape(Circle())
                            
                            Text(service.providerName)
                                .font(.nSubheadline)
                                .foregroundColor(.textSecondary)
                                .lineLimit(1)
                            
                            Spacer()
                        }
                        
                        // Rating & Price
                        HStack(spacing: Spacing.lg) {
                            // Rating
                            HStack(spacing: Spacing.xs) {
                                Image.system(AppIcon.starFill, size: IconSize.sm)
                                    .foregroundColor(.accent)
                                Text(String(format: "%.1f", service.rating))
                                    .font(.nSubheadline)
                                    .foregroundColor(.textSecondary)
                                Text("(\(service.reviewCount))")
                                    .font(.nCaption1)
                                    .foregroundColor(.textTertiary)
                            }
                            
                            Spacer()
                            
                            // Price
                            VStack(alignment: .trailing, spacing: 0) {
                                Text(service.formattedPrice)
                                    .font(.nHeadline)
                                    .foregroundColor(.textPrimary)
                                if let unit = service.priceUnit {
                                    Text(unit)
                                        .font(.nCaption2)
                                        .foregroundColor(.textTertiary)
                                }
                            }
                        }
                    }
                }
            }
        }
        .buttonStyle(PlainButtonStyle())
    }
    
    private var placeholderImage: some View {
        Rectangle()
            .fill(Color.border)
            .aspectRatio(16/9, contentMode: .fill)
            .overlay {
                Image.system(AppIcon.emptyServices, size: IconSize.xl)
                    .foregroundColor(.textTertiary)
            }
    }
}

/// Provider card
struct ProviderCard: View {
    let provider: ProviderListItem
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            Card(elevation: .level1, padding: Spacing.md) {
                HStack(spacing: Spacing.md) {
                    // Avatar
                    AsyncImage(url: provider.avatarUrl) { phase in
                        if case .success(let image) = phase {
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        } else {
                            Circle().fill(Color.border)
                        }
                    }
                    .frame(width: 56, height: 56)
                    .clipShape(Circle())
                    .overlay {
                        if provider.isVerified {
                            Image.system(AppIcon.verified, size: IconSize.lg)
                                .foregroundColor(.success)
                                .background(Circle().fill(Color.surface).frame(width: 24, height: 24))
                                .offset(x: 18, y: 18)
                        }
                    }
                    
                    // Info
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text(provider.businessName)
                            .font(.nHeadline)
                            .foregroundColor(.textPrimary)
                            .lineLimit(1)
                        
                        if let description = provider.description {
                            Text(description)
                                .font(.nSubheadline)
                                .foregroundColor(.textSecondary)
                                .lineLimit(2)
                        }
                        
                        // Categories
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: Spacing.xs) {
                                ForEach(provider.categories, id: \.self) { category in
                                    Text(category)
                                        .font(.nCaption2)
                                        .foregroundColor(.primary)
                                        .padding(.horizontal, Spacing.sm)
                                        .padding(.vertical, Spacing.xs)
                                        .background(Color.primaryLight)
                                        .cornerRadius(CornerRadius.full)
                                }
                            }
                        }
                        
                        // Rating & Stats
                        HStack(spacing: Spacing.md) {
                            HStack(spacing: Spacing.xs) {
                                Image.system(AppIcon.starFill, size: IconSize.sm)
                                    .foregroundColor(.accent)
                                Text(String(format: "%.1f", provider.rating))
                                    .font(.nSubheadline)
                                    .foregroundColor(.textSecondary)
                            }
                            
                            Text("\(provider.completedJobs) jobs")
                                .font(.nCaption1)
                                .foregroundColor(.textTertiary)
                            
                            Spacer()
                        }
                    }
                    
                    Spacer()
                    
                    Image.system(AppIcon.chevronRight, size: IconSize.md)
                        .foregroundColor(.textTertiary)
                }
            }
        }
        .buttonStyle(PlainButtonStyle())
    }
}

/// Booking card
struct BookingCard: View {
    let booking: BookingListItem
    let onTap: () -> Void
    let onAction: (BookingAction) -> Void
    
    enum BookingAction {
        case cancel, reschedule, contact, complete, review
    }
    
    var body: some View {
        Card(elevation: .level1) {
            VStack(spacing: Spacing.md) {
                // Header
                HStack {
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text(booking.serviceTitle)
                            .font(.nHeadline)
                            .foregroundColor(.textPrimary)
                        
                        Text(booking.providerName)
                            .font(.nSubheadline)
                            .foregroundColor(.textSecondary)
                    }
                    
                    Spacer()
                    
                    StatusBadge(status: booking.status)
                }
                
                // Date & Time
                HStack(spacing: Spacing.lg) {
                    Label {
                        Text(booking.formattedDate)
                            .font(.nSubheadline)
                            .foregroundColor(.textSecondary)
                    } icon: {
                        Image.system(AppIcon.calendar, size: IconSize.sm)
                            .foregroundColor(.textTertiary)
                    }
                    
                    Label {
                        Text(booking.formattedTime)
                            .font(.nSubheadline)
                            .foregroundColor(.textSecondary)
                    } icon: {
                        Image.system(AppIcon.clock, size: IconSize.sm)
                            .foregroundColor(.textTertiary)
                    }
                    
                    Spacer()
                }
                
                // Address
                HStack(spacing: Spacing.sm) {
                    Image.system(AppIcon.location, size: IconSize.sm)
                        .foregroundColor(.textTertiary)
                    Text(booking.address)
                        .font(.nSubheadline)
                        .foregroundColor(.textSecondary)
                        .lineLimit(1)
                    Spacer()
                }
                
                // Price & Actions
                HStack {
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Total")
                            .font(.nCaption1)
                            .foregroundColor(.textTertiary)
                        Text(booking.formattedPrice)
                            .font(.nHeadline)
                            .foregroundColor(.textPrimary)
                    }
                    
                    Spacer()
                    
                    // Action buttons based on status
                    actionButtons
                }
            }
        }
    }
    
    @ViewBuilder
    private var actionButtons: some View {
        switch booking.status {
        case .pending:
            Button("Annuler", action: { onAction(.cancel) })
                .destructiveButton(size: .small)
            Button("Contacter", action: { onAction(.contact) })
                .secondaryButton(size: .small)
        case .confirmed:
            Button("Reporter", action: { onAction(.reschedule) })
                .secondaryButton(size: .small)
            Button("Annuler", action: { onAction(.cancel) })
                .destructiveButton(size: .small)
        case .inProgress:
            Button("Terminer", action: { onAction(.complete) })
                .primaryButton(size: .small)
            Button("Contacter", action: { onAction(.contact) })
                .secondaryButton(size: .small)
        case .completed:
            Button("Noter", action: { onAction(.review) })
                .primaryButton(size: .small)
        default:
            EmptyView()
        }
    }
}

/// Status badge
struct StatusBadge: View {
    let status: BookingStatus
    
    enum BookingStatus {
        case pending, confirmed, inProgress, completed, cancelled, disputed
        
        var label: String {
            switch self {
            case .pending: return "En attente"
            case .confirmed: return "Confirmé"
            case .inProgress: return "En cours"
            case .completed: return "Terminé"
            case .cancelled: return "Annulé"
            case .disputed: return "Litige"
            }
        }
        
        var color: Color {
            switch self {
            case .pending: return .warning
            case .confirmed: return .primary
            case .inProgress: return .accent
            case .completed: return .success
            case .cancelled: return .error
            case .disputed: return .error
            }
        }
        
        var backgroundColor: Color {
            switch self {
            case .pending: return .warningLight
            case .confirmed: return .primaryLight
            case .inProgress: return .accent.opacity(0.15)
            case .completed: return .successLight
            case .cancelled: return .errorLight
            case .disputed: return .errorLight
            }
        }
    }
    
    var body: some View {
        Text(status.label)
            .font(.nCaption2)
            .fontWeight(.semibold)
            .foregroundColor(status.color)
            .padding(.horizontal, Spacing.sm)
            .padding(.vertical, Spacing.xs)
            .background(status.backgroundColor)
            .cornerRadius(CornerRadius.full)
    }
}

// MARK: - List Item Models

struct ServiceListItem: Identifiable {
    let id: String
    let title: String
    let categoryName: String
    let providerName: String
    let providerAvatarUrl: URL?
    let providerVerified: Bool
    let imageUrl: URL?
    let rating: Double
    let reviewCount: Int
    let price: Int // XOF
    let priceUnit: String? // "par heure", "à partir de", etc.
    let isFavorite: Bool
    
    var formattedPrice: String {
        price.formattedXOF()
    }
}

struct ProviderListItem: Identifiable {
    let id: String
    let businessName: String
    let description: String?
    let avatarUrl: URL?
    let isVerified: Bool
    let categories: [String]
    let rating: Double
    let reviewCount: Int
    let completedJobs: Int
}

struct BookingListItem: Identifiable {
    let id: String
    let serviceTitle: String
    let providerName: String
    let status: StatusBadge.BookingStatus
    let date: Date
    let startTime: Date
    let endTime: Date
    let address: String
    let price: Int // XOF
    
    var formattedDate: String {
        date.formatted(.dateTime.day().month(.wide).year().locale(Locale(identifier: "fr_FR")))
    }
    
    var formattedTime: String {
        "\(startTime.formatted(.dateTime.hour().minute())) - \(endTime.formatted(.dateTime.hour().minute()))"
    }
    
    var formattedPrice: String {
        price.formattedXOF()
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