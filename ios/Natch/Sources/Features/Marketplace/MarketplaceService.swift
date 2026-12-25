import Foundation

/// Marketplace service for customers
@MainActor
final class MarketplaceService: ObservableObject {
    @Published private(set) var categories: [Category] = []
    @Published private(set) var featuredServices: [Service] = []
    @Published private(set) var recommendedProviders: [ProviderSummary] = []
    @Published private(set) var recentlyViewed: [Service] = []
    @Published private(set) var searchResults: [Service] = []
    @Published private(set) var searchSuggestions: [String] = []
    
    @Published var isLoading = false
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    private let userDefaults: UserDefaultsService
    
    init(apiClient: APIClient, userDefaults: UserDefaultsService = UserDefaultsService()) {
        self.apiClient = apiClient
        self.userDefaults = userDefaults
    }
    
    // MARK: - Categories
    
    func loadCategories() async {
        isLoading = true
        errorMessage = nil
        
        do {
            let response: [Category] = try await apiClient.request(
                .get("/categories"),
                responseType: [Category].self
            )
            self.categories = response
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    // MARK: - Home Data
    
    func loadHomeData() async {
        isLoading = true
        errorMessage = nil
        
        await withTaskGroup(of: Void.self) { group in
            group.addTask { await self.loadFeaturedServices() }
            group.addTask { await self.loadRecommendedProviders() }
            group.addTask { await self.loadCategories() }
        }
        
        // Load recently viewed from local storage
        self.recentlyViewed = userDefaults.recentlyViewedServices.compactMap { local in
            // Convert local to Service (would need full fetch in real app)
            nil
        }
        
        isLoading = false
    }
    
    func loadFeaturedServices() async {
        do {
            let params = ServiceSearchParams(
                sort: .newest,
                limit: 10
            )
            let response: PaginatedResponse<Service> = try await apiClient.request(
                .get("/services", query: params.queryItems),
                responseType: PaginatedResponse<Service>.self
            )
            self.featuredServices = response.data.filter { $0.isFeatured }
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }
    
    func loadRecommendedProviders() async {
        // This would be a dedicated endpoint in real implementation
        // For now, fetch from services
        do {
            let response: PaginatedResponse<Service> = try await apiClient.request(
                .get("/services", query: ServiceSearchParams(limit: 20).queryItems),
                responseType: PaginatedResponse<Service>.self
            )
            // Extract unique providers
            var seen = Set<String>()
            self.recommendedProviders = response.data.compactMap { service in
                guard let provider = service.provider,
                      !seen.contains(provider.id) else { return nil }
                seen.insert(provider.id)
                return provider
            }
        } catch {
            // Silently fail for recommendations
        }
    }
    
    // MARK: - Search
    
    func searchServices(_ params: ServiceSearchParams) async {
        isLoading = true
        errorMessage = nil
        
        do {
            let response: PaginatedResponse<Service> = try await apiClient.request(
                .get("/services", query: params.queryItems),
                responseType: PaginatedResponse<Service>.self
            )
            self.searchResults = response.data
            
            // Add to search history if query exists
            if !params.query.isEmpty {
                userDefaults.addSearchTerm(params.query)
            }
        } catch {
            self.errorMessage = error.localizedDescription
            self.searchResults = []
        }
        
        isLoading = false
    }
    
    func loadMoreSearchResults(_ params: ServiceSearchParams) async {
        guard params.cursor != nil else { return }
        
        do {
            let response: PaginatedResponse<Service> = try await apiClient.request(
                .get("/services", query: params.queryItems),
                responseType: PaginatedResponse<Service>.self
            )
            self.searchResults.append(contentsOf: response.data)
        } catch {
            // Silently fail for pagination
        }
    }
    
    func getSearchSuggestions(_ query: String) async {
        // Could use a dedicated suggestions endpoint
        self.searchSuggestions = userDefaults.searchHistory
            .filter { $0.localizedCaseInsensitiveContains(query) }
            .prefix(5)
            .map { $0 }
    }
    
    // MARK: - Service Details
    
    func getServiceDetail(_ serviceId: String) async throws -> Service {
        return try await apiClient.request(
            .get("/services/\(serviceId)"),
            responseType: Service.self
        )
    }
    
    // MARK: - Favorites
    
    func addFavoriteService(_ serviceId: String) async throws {
        try await apiClient.requestVoid(.post("/favorites/services/\(serviceId)"))
    }
    
    func removeFavoriteService(_ serviceId: String) async throws {
        try await apiClient.requestVoid(.delete("/favorites/services/\(serviceId)"))
    }
    
    func addFavoriteProvider(_ providerId: String) async throws {
        try await apiClient.requestVoid(.post("/favorites/providers/\(providerId)"))
    }
    
    func removeFavoriteProvider(_ providerId: String) async throws {
        try await apiClient.requestVoid(.delete("/favorites/providers/\(providerId)"))
    }
    
    func getFavorites() async throws -> (services: [Service], providers: [ProviderSummary]) {
        // Would need dedicated endpoints
        return ([], [])
    }
    
    // MARK: - Recently Viewed
    
    func addRecentlyViewed(_ service: Service) {
        let local = UserDefaultsService.RecentlyViewedService(
            id: service.id,
            title: service.titleFr,
            imageUrl: service.primaryImageURL?.absoluteString,
            price: service.basePriceXof,
            viewedAt: Date()
        )
        userDefaults.addRecentlyViewed(local)
    }
}

// MARK: - Service List Item Conversion

extension Service {
    func toListItem(isFavorite: Bool = false) -> ServiceListItem {
        ServiceListItem(
            id: id,
            title: titleFr,
            categoryName: category?.nameFr ?? "",
            providerName: provider?.businessName ?? "",
            providerAvatarUrl: provider?.avatarURL,
            providerVerified: provider?.isVerified ?? false,
            imageUrl: primaryImageURL,
            rating: reviewsSummary?.averageRating ?? 0,
            reviewCount: reviewsSummary?.total ?? 0,
            price: basePriceXof,
            priceUnit: pricingModel == .hourly ? "par heure" : pricingModel == .startingFrom ? "à partir de" : nil,
            isFavorite: isFavorite
        )
    }
}