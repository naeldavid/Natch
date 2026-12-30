import SwiftUI

// MARK: - Tabs

enum AppTab: Int, Hashable, CaseIterable {
    case home, explore, bookings, messages, profile
}

enum ProviderTab: Int, Hashable, CaseIterable {
    case dashboard, services, bookings, earnings, profile
}

enum AdminTab: Int, Hashable, CaseIterable {
    case dashboard, users, moderation, bookings, profile
}

// MARK: - Drill-down routes

enum CustomerRoute: Hashable {
    case serviceDetail(String)
    case providerProfile(String)
    case bookingDetail(String)
    case conversation(String)
    case categoryServices(String)
    case serviceReviews(String)
    case favorites
    case recentlyViewed
    case becomeProvider
}

enum ProviderRoute: Hashable {
    case bookingDetail(String)
    case availability
    case payouts
    case verification
    case reviews
    case editProfile
    case paymentAccount
    case transactionHistory
}

// MARK: - Modals

enum AppSheet: Identifiable, Hashable {
    case notifications
    case editProfile
    case addresses
    case settings
    case support
    case reportReview(String)

    var id: String {
        switch self {
        case .notifications: return "notifications"
        case .editProfile: return "editProfile"
        case .addresses: return "addresses"
        case .settings: return "settings"
        case .support: return "support"
        case .reportReview(let id): return "reportReview_\(id)"
        }
    }
}

enum AppFullScreen: Identifiable, Hashable {
    case bookingFlow(serviceId: String)
    case serviceEditor(serviceId: String?)

    var id: String {
        switch self {
        case .bookingFlow(let id): return "bookingFlow_\(id)"
        case .serviceEditor(let id): return "serviceEditor_\(id ?? "new")"
        }
    }
}

// MARK: - Router (Coordinator)

/// Central navigation coordinator. Owns per-tab navigation paths for the
/// customer, provider and admin experiences, and modal presentation state.
@MainActor
final class AppRouter: ObservableObject {
    // Customer
    @Published var selectedTab: AppTab = .home
    @Published var homePath = NavigationPath()
    @Published var explorePath = NavigationPath()
    @Published var bookingsPath = NavigationPath()
    @Published var messagesPath = NavigationPath()
    @Published var profilePath = NavigationPath()

    // Provider
    @Published var providerSelectedTab: ProviderTab = .dashboard
    @Published var providerDashboardPath = NavigationPath()
    @Published var providerServicesPath = NavigationPath()
    @Published var providerBookingsPath = NavigationPath()
    @Published var providerEarningsPath = NavigationPath()
    @Published var providerProfilePath = NavigationPath()

    // Admin
    @Published var adminSelectedTab: AdminTab = .dashboard

    // Modals
    @Published var sheet: AppSheet?
    @Published var fullScreen: AppFullScreen?

    // MARK: Path bindings
    //
    // NOTE: `$path` property projection is only valid syntactically inside a
    // type's own scope; these helpers build the bindings explicitly.

    func customerPathBinding(for tab: AppTab) -> Binding<NavigationPath> {
        switch tab {
        case .home:
            return Binding(get: { self.homePath }, set: { self.homePath = $0 })
        case .explore:
            return Binding(get: { self.explorePath }, set: { self.explorePath = $0 })
        case .bookings:
            return Binding(get: { self.bookingsPath }, set: { self.bookingsPath = $0 })
        case .messages:
            return Binding(get: { self.messagesPath }, set: { self.messagesPath = $0 })
        case .profile:
            return Binding(get: { self.profilePath }, set: { self.profilePath = $0 })
        }
    }

    func providerPathBinding(for tab: ProviderTab) -> Binding<NavigationPath> {
        switch tab {
        case .dashboard:
            return Binding(get: { self.providerDashboardPath }, set: { self.providerDashboardPath = $0 })
        case .services:
            return Binding(get: { self.providerServicesPath }, set: { self.providerServicesPath = $0 })
        case .bookings:
            return Binding(get: { self.providerBookingsPath }, set: { self.providerBookingsPath = $0 })
        case .earnings:
            return Binding(get: { self.providerEarningsPath }, set: { self.providerEarningsPath = $0 })
        case .profile:
            return Binding(get: { self.providerProfilePath }, set: { self.providerProfilePath = $0 })
        }
    }

    // MARK: Navigation helpers

    func push(_ route: CustomerRoute, on tab: AppTab) {
        selectedTab = tab
        switch tab {
        case .home: homePath.append(route)
        case .explore: explorePath.append(route)
        case .bookings: bookingsPath.append(route)
        case .messages: messagesPath.append(route)
        case .profile: profilePath.append(route)
        }
    }

    func pushProvider(_ route: ProviderRoute, on tab: ProviderTab) {
        providerSelectedTab = tab
        switch tab {
        case .dashboard: providerDashboardPath.append(route)
        case .services: providerServicesPath.append(route)
        case .bookings: providerBookingsPath.append(route)
        case .earnings: providerEarningsPath.append(route)
        case .profile: providerProfilePath.append(route)
        }
    }

    func goToTab(_ tab: AppTab) {
        selectedTab = tab
        popToRoot()
    }

    func popToRoot() {
        homePath = NavigationPath()
        explorePath = NavigationPath()
        bookingsPath = NavigationPath()
        messagesPath = NavigationPath()
        profilePath = NavigationPath()
    }

    func popProviderToRoot() {
        providerDashboardPath = NavigationPath()
        providerServicesPath = NavigationPath()
        providerBookingsPath = NavigationPath()
        providerEarningsPath = NavigationPath()
        providerProfilePath = NavigationPath()
    }

    func openBookingFlow(serviceId: String) {
        fullScreen = .bookingFlow(serviceId: serviceId)
    }

    func openServiceEditor(serviceId: String? = nil) {
        fullScreen = .serviceEditor(serviceId: serviceId)
    }

    func dismissFullScreen() { fullScreen = nil }
    func dismissSheet() { sheet = nil }
}