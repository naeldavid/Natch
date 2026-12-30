import Foundation
import SwiftUI

/// Composition root: owns the API client, persistence, and every repository,
/// and exposes the app-level auth/session state that drives `RootView`.
///
/// The backend is the sole authority for authentication and authorization;
/// this container only caches the session and the current user derived from it.
@MainActor
final class ServiceContainer: ObservableObject {
    /// App-wide shared instance. Views create view models with this default;
    /// tests inject a container built over a mock transport instead.
    ///
    /// Reading the immutable shared reference is safe from nonisolated
    /// contexts (e.g. default argument expressions); a nonisolated init only
    /// assigns stored properties — all mutable state stays MainActor-isolated.
    nonisolated static let shared = ServiceContainer()

    // Infrastructure
    let api: APIClient
    let keychain: KeychainService
    let userDefaults: UserDefaultsService

    // Repositories
    let auth: AuthRepository
    let users: UserRepository
    let catalog: CatalogRepository
    let bookings: BookingRepository
    let payments: PaymentRepository
    let providers: ProviderRepository
    let admin: AdminRepository
    let reviews: ReviewRepository
    let messaging: MessagingRepository
    let notifications: NotificationRepository

    // App state
    @Published var currentUser: User?
    @Published var isCheckingSession = true
    @Published var publicConfig: PublicConfig = .empty

    nonisolated init(api: APIClient? = nil) {
        let keychain = KeychainService()
        let userDefaults = UserDefaultsService()
        self.keychain = keychain
        self.userDefaults = userDefaults
        let api = api ?? APIClient(keychain: keychain)
        self.api = api

        self.auth = AuthRepository(api: api)
        self.users = UserRepository(api: api)
        self.catalog = CatalogRepository(api: api)
        self.bookings = BookingRepository(api: api)
        self.payments = PaymentRepository(api: api)
        self.providers = ProviderRepository(api: api)
        self.admin = AdminRepository(api: api)
        self.reviews = ReviewRepository(api: api)
        self.messaging = MessagingRepository(api: api)
        self.notifications = NotificationRepository(api: api)

        // When the API client determines the session is unrecoverable, drop
        // back to the unauthenticated state.
        api.onUnauthenticated = { [weak self] in
            Task { @MainActor in
                self?.currentUser = nil
            }
        }
    }

    // MARK: - Session lifecycle

    /// Restore any persisted session and load public config. Called once at launch.
    func bootstrap() async {
        defer { isCheckingSession = false }

        // Public config is best effort and must never block launch.
        Task { [weak self] in
            guard let self else { return }
            let config = (try? await self.payments.publicConfig()) ?? .empty
            self.publicConfig = config
        }

        // Restore the user if a session exists.
        guard keychain.getAccessToken() != nil || keychain.getRefreshToken() != nil else {
            currentUser = nil
            return
        }
        do {
            currentUser = try await auth.me()
        } catch {
            api.clearSession()
            currentUser = nil
        }
    }

    /// Persist a fresh session after login/register/Apple and update the user.
    func handleAuthResult(_ result: AuthResult) {
        api.updateSession(accessToken: result.session.accessToken, refreshToken: result.session.refreshToken)
        currentUser = result.user
    }

    func signOut() async {
        await auth.logout()
        currentUser = nil
        userDefaults.clearUserData()
    }

    /// Refresh the cached current user (e.g. after editing the profile).
    func refreshCurrentUser() async {
        guard currentUser != nil else { return }
        if let user = try? await auth.me() {
            currentUser = user
        }
    }

    // MARK: - Convenience

    var isAuthenticated: Bool { currentUser != nil }
    var isProvider: Bool { currentUser?.isProvider ?? false }
    var isAdmin: Bool { currentUser?.role == .admin }
    var isPaymentsEnabled: Bool { publicConfig.paymentsEnabled ?? false }
}