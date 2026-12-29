import Foundation

/// View model for the provider "Profil" tab: loads the provider's own profile
/// (business name, verification status) for the header.
@MainActor
final class ProviderProfileViewModel: ObservableObject {
    @Published var profile: ProviderProfile?
    @Published var isLoading = false
    @Published var error: APIError?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        if profile == nil {
            isLoading = true
        }
        defer { isLoading = false }
        do {
            profile = try await container.providers.myProfile()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}