import SwiftUI

/// Map a full service detail to its list-item representation (favorites and
/// recently-viewed screens resolve ids to summaries).
extension ServiceDetail {
    func toListItem() -> ServiceListItem {
        ServiceListItem(
            id: id,
            titleFr: titleFr,
            descriptionFr: descriptionFr,
            pricingModel: pricingModel,
            basePriceXof: basePriceXof,
            currency: currency,
            estimatedDurationMinutes: estimatedDurationMinutes,
            isFeatured: isFeatured,
            viewCount: viewCount,
            primaryImage: (images.first(where: { $0.isPrimary }) ?? images.first)?.imageUrl,
            category: category,
            provider: provider.map { detail in
                ServiceProviderSummary(
                    id: detail.id,
                    businessName: detail.businessName,
                    city: detail.city,
                    avatarUrl: detail.avatarUrl,
                    verificationStatus: detail.verificationStatus,
                    averageRating: detail.averageRating,
                    totalReviews: detail.totalReviews
                )
            },
            createdAt: createdAt
        )
    }
}

@MainActor
final class FavoritesViewModel: ObservableObject {
    @Published var services: [ServiceListItem] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = services.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            let favorites = try await container.users.favorites()
            let serviceFavorites = favorites.filter { $0.targetType == "service" }
            // Resolve each favorite to its service (best effort, concurrent).
            let resolved = await withTaskGroup(of: ServiceListItem?.self) { group in
                for favorite in serviceFavorites {
                    group.addTask {
                        try? await self.container.catalog.serviceDetail(favorite.targetId).toListItem()
                    }
                }
                var items: [ServiceListItem] = []
                for await item in group {
                    if let item { items.append(item) }
                }
                return items
            }
            services = resolved
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func remove(_ service: ServiceListItem) async {
        do {
            let favorites = try await container.users.favorites()
            if let favorite = favorites.first(where: { $0.targetType == "service" && $0.targetId == service.id }) {
                try await container.users.removeFavorite(favorite.id)
                services.removeAll { $0.id == service.id }
            }
        } catch {
            // Best effort.
        }
    }
}

struct FavoritesView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: FavoritesViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: FavoritesViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.services.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.services.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.services.isEmpty {
                EmptyState(
                    title: "Aucun favori",
                    description: "Ajoutez des services à vos favoris pour les retrouver ici.",
                    systemImage: "heart",
                    actionTitle: "Explorer des services"
                ) {
                    router.goToTab(.explore)
                }
            } else {
                ScrollView {
                    LazyVStack(spacing: Spacing.md) {
                        ForEach(viewModel.services) { service in
                            ServiceCard(service: service)
                                .onTapGesture {
                                    router.push(.serviceDetail(service.id), on: .profile)
                                }
                                .contextMenu {
                                    Button(role: .destructive) {
                                        Task { await viewModel.remove(service) }
                                    } label: {
                                        Label("Retirer des favoris", systemImage: "heart.slash")
                                    }
                                }
                        }
                    }
                    .padding(Spacing.screenPadding)
                }
            }
        }
        .navigationTitle("Mes favoris")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }
}

// MARK: - Recently viewed

@MainActor
final class RecentlyViewedViewModel: ObservableObject {
    @Published var services: [ServiceListItem] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = services.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            let viewed = try await container.users.recentlyViewed()
            let resolved = await withTaskGroup(of: ServiceListItem?.self) { group in
                for entry in viewed {
                    group.addTask {
                        try? await self.container.catalog.serviceDetail(entry.serviceId).toListItem()
                    }
                }
                var items: [ServiceListItem] = []
                for await item in group {
                    if let item { items.append(item) }
                }
                return items
            }
            services = resolved
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct RecentlyViewedView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: RecentlyViewedViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: RecentlyViewedViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.services.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.services.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.services.isEmpty {
                EmptyState(
                    title: "Aucun service récent",
                    description: "Les services que vous consultez apparaîtront ici.",
                    systemImage: "clock.arrow.circlepath",
                    actionTitle: "Explorer"
                ) {
                    router.goToTab(.explore)
                }
            } else {
                ScrollView {
                    LazyVStack(spacing: Spacing.md) {
                        ForEach(viewModel.services) { service in
                            ServiceCard(service: service)
                                .onTapGesture {
                                    router.push(.serviceDetail(service.id), on: .profile)
                                }
                        }
                    }
                    .padding(Spacing.screenPadding)
                }
            }
        }
        .navigationTitle("Vus récemment")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }
}