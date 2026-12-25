import Foundation
import Supabase

/// Protocol for services to enable testing
protocol ServiceProtocol {}

/// Dependency Injection Container
@MainActor
final class ServiceContainer: ObservableObject {
    static let shared = ServiceContainer()
    
    // Core services
    let apiClient: APIClient
    let authService: AuthService
    let marketplaceService: MarketplaceService
    let bookingService: BookingService
    let paymentService: PaymentService
    let messagingService: MessagingService
    let notificationService: NotificationService
    let providerService: ProviderService
    
    // Persistence
    let keychain: KeychainService
    let userDefaults: UserDefaultsService
    
    // Supabase
    let supabaseClient: SupabaseClient
    
    private init() {
        // Initialize Supabase client
        let supabaseURL = URL(string: Config.supabaseURL)!
        let supabaseKey = Config.supabaseAnonKey
        self.supabaseClient = SupabaseClient(supabaseURL: supabaseURL, supabaseKey: supabaseKey)
        
        // Initialize core services
        self.keychain = KeychainService()
        self.userDefaults = UserDefaultsService()
        
        // Initialize API client with auth interceptor
        self.apiClient = APIClient(
            baseURL: Config.apiBaseURL,
            supabaseClient: supabaseClient,
            keychain: keychain
        )
        
        // Initialize feature services
        self.authService = AuthService(apiClient: apiClient, supabaseClient: supabaseClient, keychain: keychain)
        self.marketplaceService = MarketplaceService(apiClient: apiClient)
        self.bookingService = BookingService(apiClient: apiClient)
        self.paymentService = PaymentService(apiClient: apiClient)
        self.messagingService = MessagingService(apiClient: apiClient, supabaseClient: supabaseClient)
        self.notificationService = NotificationService(apiClient: apiClient, supabaseClient: supabaseClient)
        self.providerService = ProviderService(apiClient: apiClient)
    }
    
    /// Reset container for testing or logout
    func reset() {
        keychain.clear()
        userDefaults.clearUserData()
        Task {
            await authService.signOut()
        }
    }
}

/// Configuration constants
enum Config {
    static let supabaseURL = "https://your-project.supabase.co"
    static let supabaseAnonKey = "your-anon-key"
    static let apiBaseURL = "https://api.natch.sn/api/v1"
    static let stripePublishableKey = "pk_test_your_key"
    
    // Feature flags
    static let enableAppleSignIn = true
    static let enablePushNotifications = true
    static let enableAnalytics = true
}