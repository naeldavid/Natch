import SwiftUI

@MainActor
final class ServiceDetailViewModel: ObservableObject {
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var service: ServiceDetail?
    @Published var reviews: [ReviewListItem] = []
    @Published var isFavorite = false

    let container: ServiceContainer
    let serviceId: String

    init(serviceId: String, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
        self.container = container
    }

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            service = try await container.catalog.serviceDetail(serviceId)
            reviews = (try? await container.reviews.list(serviceId: serviceId))?.data ?? []
            // Best effort: record for the recently-viewed list (auth only).
            if container.currentUser != nil {
                await container.users.recordRecentlyViewed(serviceId)
            }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func toggleFavorite() async {
        guard container.currentUser != nil else { return }
        do {
            if isFavorite {
                // Remove: find the favorite id for this service.
                let favorites = try await container.users.favorites()
                if let fav = favorites.first(where: { $0.targetType == "service" && $0.targetId == serviceId }) {
                    try await container.users.removeFavorite(fav.id)
                }
                isFavorite = false
            } else {
                try await container.users.addFavorite(targetType: "service", targetId: serviceId)
                isFavorite = true
            }
        } catch {
            // Best effort
        }
    }
}

struct ServiceDetailView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: ServiceDetailViewModel

    let serviceId: String

    init(serviceId: String, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
        _viewModel = StateObject(wrappedValue: ServiceDetailViewModel(serviceId: serviceId, container: container))
    }

    var body: some View {
        StateWrapper(
            isLoading: viewModel.isLoading && viewModel.service == nil,
            error: viewModel.error,
            onRetry: { Task { await viewModel.load() } }
        ) {
            if let service = viewModel.service {
                content(service)
            }
        }
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await viewModel.toggleFavorite() }
                } label: {
                    Image.nSymbol(viewModel.isFavorite ? "heart.fill" : "heart", size: 18)
                        .foregroundColor(viewModel.isFavorite ? .error : .textPrimary)
                }
                .accessibilityLabel(viewModel.isFavorite ? "Retirer des favoris" : "Ajouter aux favoris")
            }
        }
    }

    @ViewBuilder
    private func content(_ service: ServiceDetail) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.xl) {
                gallery(service)
                VStack(alignment: .leading, spacing: Spacing.lg) {
                    titleBlock(service)
                    if let provider = service.provider {
                        providerBlock(provider)
                    }
                    descriptionBlock(service)
                    if !service.packages.isEmpty {
                        packagesBlock(service.packages)
                    }
                    if !service.addOns.isEmpty {
                        addOnsBlock(service.addOns)
                    }
                    if !service.locations.isEmpty {
                        locationBlock(service.locations)
                    }
                    reviewsBlock
                }
                .padding(.horizontal, Spacing.screenPadding)
            }
            .padding(.bottom, 100)
        }
        .ignoresSafeArea(edges: .top)
        .safeAreaInset(edge: .bottom) {
            bookingBar(service)
        }
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func gallery(_ service: ServiceDetail) -> some View {
        Group {
            if service.images.isEmpty {
                ZStack {
                    Color.surfaceHover
                    Image.nSymbol("photo", size: 48).foregroundColor(.textTertiary)
                }
                .frame(height: 260)
            } else {
                TabView {
                    ForEach(service.images) { image in
                        AsyncImage(url: image.url) { phase in
                            switch phase {
                            case .success(let img):
                                img.resizable().scaledToFill()
                            default:
                                Color.surfaceHover
                            }
                        }
                        .frame(height: 260)
                        .clipped()
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .automatic))
            }
        }
    }

    private func titleBlock(_ service: ServiceDetail) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            if service.isFeatured {
                NatchBadge(text: "À la une", tone: .brand, systemImage: "star.fill")
            }
            Text(service.titleFr)
                .font(.nTitle1)
                .foregroundColor(.textPrimary)
            HStack {
                RatingStars(rating: service.reviewsSummary.averageRating)
                Text(String(format: "%.1f", service.reviewsSummary.averageRating))
                    .nFootnote.foregroundColor(.textSecondary)
                Text("(\(service.reviewsSummary.totalReviews) avis)")
                    .nFootnote.foregroundColor(.textTertiary)
            }
            if let category = service.category {
                NatchBadge(text: category.nameFr, tone: .neutral)
            }
        }
    }

    private func providerBlock(_ provider: ServiceDetailProvider) -> some View {
        Button {
            router.push(.providerProfile(provider.id), on: .explore)
        } label: {
            HStack(spacing: Spacing.md) {
                NatchAvatar(imageURL: provider.avatarURL, initials: initials(provider.businessName), size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(provider.businessName)
                            .nHeadline.foregroundColor(.textPrimary)
                        if provider.isVerified {
                            Image.nSymbol("checkmark.seal.fill", size: 14).foregroundColor(.brand)
                        }
                    }
                    if provider.isVerified {
                        Text("Prestataire vérifié")
                            .nCaption1.foregroundColor(.success)
                    }
                    Text("\(provider.totalCompletedBookings) prestations · \(provider.totalReviews) avis")
                        .nCaption1.foregroundColor(.textSecondary)
                }
                Spacer()
                Image.nSymbol("chevron.right", size: 14).foregroundColor(.textTertiary)
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.md)
            .nElevation1()
        }
        .buttonStyle(.plain)
    }

    private func descriptionBlock(_ service: ServiceDetail) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Description")
                .nHeadline.foregroundColor(.textPrimary)
            Text(service.descriptionFr)
                .nBody.foregroundColor(.textSecondary)
        }
    }

    private func packagesBlock(_ packages: [ServicePackage]) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Formules")
                .nHeadline.foregroundColor(.textPrimary)
            ForEach(packages) { pkg in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(pkg.nameFr).nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                        if let desc = pkg.descriptionFr {
                            Text(desc).nCaption1.foregroundColor(.textSecondary)
                        }
                    }
                    Spacer()
                    Text(pkg.priceXof.formattedXOF()).nHeadline.foregroundColor(.brand)
                }
                .padding(Spacing.md)
                .background(Color.surface)
                .nClip(CornerRadius.sm)
            }
        }
    }

    private func addOnsBlock(_ addOns: [ServiceAddOn]) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Options supplémentaires")
                .nHeadline.foregroundColor(.textPrimary)
            ForEach(addOns) { addOn in
                HStack {
                    Text(addOn.nameFr).nSubheadline.foregroundColor(.textPrimary)
                    Spacer()
                    Text(addOn.priceXof.formattedXOF()).nFootnote.foregroundColor(.textSecondary)
                }
            }
        }
    }

    private func locationBlock(_ locations: [ServiceLocation]) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Lieu")
                .nHeadline.foregroundColor(.textPrimary)
            ForEach(locations) { loc in
                HStack(spacing: Spacing.sm) {
                    Image.nSymbol("mappin.and.ellipse", size: 16).foregroundColor(.brand)
                    Text(locationText(loc)).nFootnote.foregroundColor(.textSecondary)
                }
            }
        }
    }

    private var reviewsBlock: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                Text("Avis")
                    .nHeadline.foregroundColor(.textPrimary)
                Spacer()
                if !viewModel.reviews.isEmpty {
                    Button("Voir tout") {
                        router.push(.serviceReviews(viewModel.serviceId), on: .explore)
                    }
                    .nFootnote.foregroundColor(.brand)
                }
            }
            if viewModel.reviews.isEmpty {
                Text("Aucun avis pour le moment.")
                    .nFootnote.foregroundColor(.textTertiary)
            } else {
                ForEach(viewModel.reviews.prefix(3)) { review in
                    ReviewRow(review: review)
                }
            }
        }
    }

    private func bookingBar(_ service: ServiceDetail) -> some View {
        HStack {
            VStack(alignment: .leading, spacing: 0) {
                if service.pricingModel == .startingFrom {
                    Text("À partir de").nCaption1.foregroundColor(.textSecondary)
                }
                Text(service.basePriceXof.formattedXOF())
                    .nTitle3.fontWeight(.bold).foregroundColor(.textPrimary)
            }
            Spacer()
            NatchButton("Réserver") {
                router.openBookingFlow(serviceId: service.id)
            }
            .frame(width: 160)
        }
        .padding(Spacing.md)
        .padding(.bottom, Spacing.sm)
        .background(Color.surface)
        .nClip(CornerRadius.lg, corners: [.topLeft, .topRight])
        .nElevation3()
    }

    private func locationText(_ loc: ServiceLocation) -> String {
        switch loc.locationType {
        case .providerTravels: return "Le prestataire se déplace"
        case .customerVisits: return "Le client se déplace"
        case .remote: return "À distance"
        case .specificAddress: return [loc.addressLine1, loc.city].compactMap { $0 }.joined(separator: ", ")
        }
    }

    private func initials(_ name: String) -> String {
        let parts = name.split(separator: " ")
        let first = parts.first?.prefix(1) ?? "?"
        let second = parts.count > 1 ? parts[1].prefix(1) : ""
        return "\(first)\(second)".uppercased()
    }
}

// MARK: - Review row (shared)

struct ReviewRow: View {
    let review: ReviewListItem

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            HStack {
                Text(review.authorName)
                    .nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                Spacer()
                RatingStars(rating: Double(review.rating), size: 12)
            }
            if let title = review.titleFr, !title.isEmpty {
                Text(title).nFootnote.fontWeight(.medium).foregroundColor(.textPrimary)
            }
            if let comment = review.commentFr, !comment.isEmpty {
                Text(comment).nCaption1.foregroundColor(.textSecondary)
            }
            if review.hasProviderResponse, let response = review.providerResponse {
                Text("Réponse : \(response)")
                    .nCaption1.italic().foregroundColor(.textTertiary)
                    .padding(.top, 2)
            }
            Text(review.createdAt.nShortDateString)
                .nCaption2.foregroundColor(.textTertiary)
        }
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface)
        .nClip(CornerRadius.sm)
    }
}

// MARK: - Provider public profile

/// View model for the *public* provider profile screen (marketplace view).
/// Distinct from `ProviderProfileViewModel` (the provider's own tab).
@MainActor
final class ProviderPublicProfileViewModel: ObservableObject {
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var profile: ProviderPublicProfile?
    @Published var reviews: [ReviewListItem] = []

    let container: ServiceContainer
    let providerId: String

    init(providerId: String, container: ServiceContainer = .shared) {
        self.providerId = providerId
        self.container = container
    }

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            profile = try await container.providers.publicProfile(providerId)
            reviews = (try? await container.reviews.list(providerId: providerId))?.data ?? []
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct ProviderProfileView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: ProviderPublicProfileViewModel

    let providerId: String

    init(providerId: String, container: ServiceContainer = .shared) {
        self.providerId = providerId
        _viewModel = StateObject(wrappedValue: ProviderPublicProfileViewModel(providerId: providerId, container: container))
    }

    var body: some View {
        StateWrapper(
            isLoading: viewModel.isLoading && viewModel.profile == nil,
            error: viewModel.error,
            onRetry: { Task { await viewModel.load() } }
        ) {
            if let profile = viewModel.profile {
                ScrollView {
                    VStack(alignment: .leading, spacing: Spacing.xl) {
                        header(profile)
                        stats(profile)
                        if let description = profile.description, !description.isEmpty {
                            VStack(alignment: .leading, spacing: Spacing.sm) {
                                Text("À propos").nHeadline.foregroundColor(.textPrimary)
                                Text(description).nBody.foregroundColor(.textSecondary)
                            }
                        }
                        reviewsSection
                    }
                    .padding(Spacing.screenPadding)
                    .padding(.bottom, Spacing.xxl)
                }
            }
        }
        .background(Color.background.ignoresSafeArea())
        .navigationTitle("Prestataire")
        .navigationBarTitleDisplayMode(.inline)
        .task { await viewModel.load() }
    }

    private func header(_ profile: ProviderPublicProfile) -> some View {
        VStack(spacing: Spacing.md) {
            NatchAvatar(imageURL: profile.avatarURL, initials: initials(profile.businessName), size: 88)
            VStack(spacing: Spacing.xs) {
                HStack(spacing: 4) {
                    Text(profile.businessName)
                        .font(.nTitle2).foregroundColor(.textPrimary)
                    if profile.verificationStatus.isVerified {
                        Image.nSymbol("checkmark.seal.fill", size: 18).foregroundColor(.brand)
                    }
                }
                if let city = profile.city {
                    Text(city).nFootnote.foregroundColor(.textSecondary)
                }
                AnyStatusBadge(profile.verificationStatus)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, Spacing.lg)
    }

    private func stats(_ profile: ProviderPublicProfile) -> some View {
        HStack(spacing: Spacing.md) {
            StatPill(value: String(format: "%.1f", profile.averageRating), label: "Note", icon: "star.fill")
            StatPill(value: "\(profile.totalCompletedBookings)", label: "Prestations", icon: "checkmark.circle.fill")
            StatPill(value: "\(profile.approvedServicesCount)", label: "Services", icon: "briefcase.fill")
        }
    }

    private var reviewsSection: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Avis (\(viewModel.reviews.count))")
                .nHeadline.foregroundColor(.textPrimary)
            if viewModel.reviews.isEmpty {
                Text("Aucun avis pour le moment.")
                    .nFootnote.foregroundColor(.textTertiary)
            } else {
                ForEach(viewModel.reviews) { review in
                    ReviewRow(review: review)
                }
            }
        }
    }

    private func initials(_ name: String) -> String {
        let parts = name.split(separator: " ")
        let first = parts.first?.prefix(1) ?? "?"
        let second = parts.count > 1 ? parts[1].prefix(1) : ""
        return "\(first)\(second)".uppercased()
    }
}

struct StatPill: View {
    let value: String
    let label: String
    let icon: String

    var body: some View {
        VStack(spacing: Spacing.xs) {
            Image.nSymbol(icon, size: 18).foregroundColor(.brand)
            Text(value).nTitle3.fontWeight(.bold).foregroundColor(.textPrimary)
            Text(label).nCaption2.foregroundColor(.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }
}