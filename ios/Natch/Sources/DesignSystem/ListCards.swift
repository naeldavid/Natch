import SwiftUI

// MARK: - Service card

struct ServiceCard: View {
    let service: ServiceListItem

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Image
            Group {
                if let url = service.imageUrl {
                    AsyncImage(url: url) { phase in
                        switch phase {
                        case .success(let image):
                            image.resizable().scaledToFill()
                        default:
                            placeholderImage
                        }
                    }
                } else {
                    placeholderImage
                }
            }
            .frame(height: 150)
            .frame(maxWidth: .infinity)
            .background(Color.surfaceHover)
            .clipped()

            VStack(alignment: .leading, spacing: Spacing.sm) {
                Text(service.titleFr)
                    .nHeadline
                    .foregroundColor(.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)

                if let provider = service.provider {
                    HStack(spacing: 4) {
                        if provider.isVerified {
                            Image.nSymbol("checkmark.seal.fill", size: 13)
                                .foregroundColor(.brand)
                        }
                        Text(provider.businessName)
                            .nFootnote
                            .foregroundColor(.textSecondary)
                            .lineLimit(1)
                    }
                }

                HStack {
                    if service.provider != nil && (service.provider?.totalReviews ?? 0) > 0 {
                        RatingStars(rating: service.provider?.averageRating ?? 0, size: 12)
                        Text(String(format: "%.1f", service.provider?.averageRating ?? 0))
                            .nCaption1
                            .foregroundColor(.textSecondary)
                        Text("(\(service.provider?.totalReviews ?? 0))")
                            .nCaption1
                            .foregroundColor(.textTertiary)
                    }
                    Spacer()
                }

                HStack(alignment: .bottom) {
                    PriceText(
                        amount: service.basePriceXof,
                        pricingModel: service.pricingModel,
                        size: .nTitle3
                    )
                    Spacer()
                    if let category = service.category {
                        NatchBadge(text: category.nameFr, tone: .neutral)
                    }
                }
            }
            .padding(Spacing.md)
        }
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }

    private var placeholderImage: some View {
        ZStack {
            Color.surfaceHover
            Image.nSymbol("photo", size: 32)
                .foregroundColor(.textTertiary)
        }
    }
}

// MARK: - Provider card

struct ProviderCard: View {
    let provider: ProviderPublicProfile

    var body: some View {
        HStack(spacing: Spacing.md) {
            NatchAvatar(imageURL: provider.avatarURL, initials: initials, size: 56)

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 4) {
                    Text(provider.businessName)
                        .nHeadline
                        .foregroundColor(.textPrimary)
                        .lineLimit(1)
                    if provider.verificationStatus.isVerified {
                        Image.nSymbol("checkmark.seal.fill", size: 14)
                            .foregroundColor(.brand)
                    }
                }
                if let city = provider.city {
                    Text(city)
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
                HStack(spacing: 6) {
                    RatingStars(rating: provider.averageRating, size: 12)
                    Text(String(format: "%.1f", provider.averageRating))
                        .nCaption1
                        .foregroundColor(.textSecondary)
                    Text("(\(provider.totalReviews))")
                        .nCaption1
                        .foregroundColor(.textTertiary)
                }
            }
            Spacer()
            Image.nSymbol("chevron.right", size: 14)
                .foregroundColor(.textTertiary)
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }

    private var initials: String {
        let parts = provider.businessName.split(separator: " ")
        let first = parts.first?.prefix(1) ?? "?"
        let second = parts.count > 1 ? parts[1].prefix(1) : ""
        return "\(first)\(second)".uppercased()
    }
}

// MARK: - Booking card

struct BookingCard: View {
    let booking: BookingListItem
    var showsCustomer: Bool = false   // provider view shows customer; customer view shows provider

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                Text(booking.service?.titleFr ?? "Prestation")
                    .nHeadline
                    .foregroundColor(.textPrimary)
                    .lineLimit(1)
                Spacer()
                AnyStatusBadge(booking.status)
            }

            HStack(spacing: 4) {
                Image.nSymbol("calendar", size: 13)
                    .foregroundColor(.textTertiary)
                Text(booking.scheduledStartAt.nDateTimeString)
                    .nFootnote
                    .foregroundColor(.textSecondary)
            }

            if showsCustomer, let customer = booking.customer {
                HStack(spacing: 4) {
                    Image.nSymbol("person", size: 13)
                        .foregroundColor(.textTertiary)
                    Text(customer.displayName.isEmpty ? "Client" : customer.displayName)
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
            } else if !showsCustomer, let provider = booking.provider {
                HStack(spacing: 4) {
                    Image.nSymbol("person", size: 13)
                        .foregroundColor(.textTertiary)
                    Text(provider.businessName)
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
            }

            Divider()

            HStack {
                Text(booking.bookingNumber)
                    .nCaption1
                    .foregroundColor(.textTertiary)
                    .font(.system(.caption, design: .monospaced))
                Spacer()
                Text(booking.totalAmountXof.formattedXOF())
                    .nHeadline
                    .foregroundColor(.textPrimary)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }
}

// MARK: - Compact service row (for provider's own services list)

struct ProviderServiceRow: View {
    let service: ServiceListItem
    var onEdit: () -> Void

    var body: some View {
        HStack(spacing: Spacing.md) {
            // Image
            Group {
                if let url = service.imageUrl {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFill()
                        } else {
                            Color.surfaceHover
                        }
                    }
                } else {
                    Color.surfaceHover
                }
            }
            .frame(width: 64, height: 64)
            .clipShape(RoundedRectangle(cornerRadius: CornerRadius.sm))

            VStack(alignment: .leading, spacing: 4) {
                Text(service.titleFr)
                    .nSubheadline
                    .fontWeight(.semibold)
                    .foregroundColor(.textPrimary)
                    .lineLimit(1)
                Text(service.basePriceXof.formattedXOF())
                    .nFootnote
                    .foregroundColor(.textSecondary)
                AnyStatusBadgeModeration(service.moderationStatus ?? "")
            }
            Spacer()
            Button(action: onEdit) {
                Image.nSymbol("pencil", size: 16)
                    .foregroundColor(.brand)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Modifier")
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }
}

/// Small moderation-status label for provider service rows.
struct AnyStatusBadgeModeration: View {
    let status: String

    init(_ status: String) { self.status = status }

    var body: some View {
        NatchBadge(text: label, tone: tone)
    }

    private var label: String {
        switch status {
        case "draft": return "Brouillon"
        case "pending_review": return "En revue"
        case "approved": return "Approuvé"
        case "rejected": return "Refusé"
        case "suspended": return "Suspendu"
        default: return status
        }
    }

    private var tone: BadgeTone {
        switch status {
        case "approved": return .success
        case "pending_review": return .warning
        case "rejected", "suspended": return .error
        default: return .neutral
        }
    }
}