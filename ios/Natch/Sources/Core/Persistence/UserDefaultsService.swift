import Foundation

/// UserDefaults wrapper for app preferences.
/// `UserDefaults` is thread-safe and this class holds no mutable state of its
/// own, so it is safe to share across isolation domains (e.g. the nonisolated
/// `ServiceContainer` initializer).
final class UserDefaultsService: ObservableObject, @unchecked Sendable {
    private let defaults = UserDefaults.standard
    private let suiteName = "sn.natch.app"
    
    private enum Keys {
        static let hasSeenOnboarding = "has_seen_onboarding"
        static let preferredLanguage = "preferred_language"
        static let notificationPreferences = "notification_preferences"
        static let lastKnownLocation = "last_known_location"
        static let searchHistory = "search_history"
        static let recentlyViewedServices = "recently_viewed_services"
        static let appVersion = "app_version"
        static let buildNumber = "build_number"
    }
    
    // MARK: - Onboarding
    
    var hasSeenOnboarding: Bool {
        get { defaults.bool(forKey: Keys.hasSeenOnboarding) }
        set { defaults.set(newValue, forKey: Keys.hasSeenOnboarding) }
    }
    
    // MARK: - Language
    
    var preferredLanguage: String {
        get { defaults.string(forKey: Keys.preferredLanguage) ?? "fr" }
        set { defaults.set(newValue, forKey: Keys.preferredLanguage) }
    }
    
    // MARK: - Notification Preferences
    
    struct NotificationPreferences: Codable {
        var push: Bool = true
        var email: Bool = true
        var sms: Bool = false
        var bookingUpdates: Bool = true
        var messages: Bool = true
        var promotions: Bool = false
        var payouts: Bool = true
    }
    
    var notificationPreferences: NotificationPreferences {
        get {
            guard let data = defaults.data(forKey: Keys.notificationPreferences),
                  let prefs = try? JSONDecoder().decode(NotificationPreferences.self, from: data) else {
                return NotificationPreferences()
            }
            return prefs
        }
        set {
            if let data = try? JSONEncoder().encode(newValue) {
                defaults.set(data, forKey: Keys.notificationPreferences)
            }
        }
    }
    
    // MARK: - Location
    
    struct Location: Codable {
        let latitude: Double
        let longitude: Double
        let city: String
        let region: String
        let timestamp: Date
    }
    
    var lastKnownLocation: Location? {
        get {
            guard let data = defaults.data(forKey: Keys.lastKnownLocation),
                  let location = try? JSONDecoder().decode(Location.self, from: data) else {
                return nil
            }
            return location
        }
        set {
            if let data = try? JSONEncoder().encode(newValue) {
                defaults.set(data, forKey: Keys.lastKnownLocation)
            }
        }
    }
    
    // MARK: - Search History
    
    var searchHistory: [String] {
        get { defaults.stringArray(forKey: Keys.searchHistory) ?? [] }
        set { defaults.set(newValue, forKey: Keys.searchHistory) }
    }
    
    func addSearchTerm(_ term: String) {
        var history = searchHistory
        history.removeAll { $0.lowercased() == term.lowercased() }
        history.insert(term, at: 0)
        if history.count > 20 { history = Array(history.prefix(20)) }
        searchHistory = history
    }
    
    func clearSearchHistory() {
        defaults.removeObject(forKey: Keys.searchHistory)
    }
    
    // MARK: - Recently Viewed
    
    struct RecentlyViewedService: Codable {
        let id: String
        let title: String
        let imageUrl: String?
        let price: Int
        let viewedAt: Date
    }
    
    var recentlyViewedServices: [RecentlyViewedService] {
        get {
            guard let data = defaults.data(forKey: Keys.recentlyViewedServices),
                  let services = try? JSONDecoder().decode([RecentlyViewedService].self, from: data) else {
                return []
            }
            return services
        }
        set {
            if let data = try? JSONEncoder().encode(newValue) {
                defaults.set(data, forKey: Keys.recentlyViewedServices)
            }
        }
    }
    
    func addRecentlyViewed(_ service: RecentlyViewedService) {
        var services = recentlyViewedServices
        services.removeAll { $0.id == service.id }
        services.insert(service, at: 0)
        if services.count > 20 { services = Array(services.prefix(20)) }
        recentlyViewedServices = services
    }
    
    // MARK: - Version Tracking
    
    var currentAppVersion: String {
        Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
    }
    
    var currentBuildNumber: String {
        Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"
    }
    
    var isFirstLaunch: Bool {
        let storedVersion = defaults.string(forKey: Keys.appVersion)
        let storedBuild = defaults.string(forKey: Keys.buildNumber)
        return storedVersion != currentAppVersion || storedBuild != currentBuildNumber
    }
    
    func markVersionLaunched() {
        defaults.set(currentAppVersion, forKey: Keys.appVersion)
        defaults.set(currentBuildNumber, forKey: Keys.buildNumber)
    }
    
    // MARK: - Clear User Data
    
    func clearUserData() {
        defaults.removeObject(forKey: Keys.notificationPreferences)
        defaults.removeObject(forKey: Keys.lastKnownLocation)
        defaults.removeObject(forKey: Keys.searchHistory)
        defaults.removeObject(forKey: Keys.recentlyViewedServices)
    }
}