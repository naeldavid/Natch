import SwiftUI

/// Customer experience: 5 tabs, each a NavigationStack driven by the router.
struct MainTabView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        TabView(selection: $router.selectedTab) {
            tabRoot(.home, "Accueil", "house.fill") {
                HomeView()
            }
            tabRoot(.explore, "Explorer", "magnifyingglass") {
                ExploreView()
            }
            tabRoot(.bookings, "Réservations", "calendar") {
                BookingsListView()
            }
            tabRoot(.messages, "Messages", "message.fill") {
                MessagesListView()
            }
            tabRoot(.profile, "Profil", "person.fill") {
                ProfileView()
            }
        }
        .tint(.brand)
    }

    @ViewBuilder
    private func tabRoot(
        _ tab: AppTab,
        _ title: String,
        _ icon: String,
        @ViewBuilder content: () -> some View
    ) -> some View {
        NavigationStack(path: router.customerPathBinding(for: tab)) {
            content()
                .navigationDestination(for: CustomerRoute.self) { route in
                    CustomerRouteView(route: route)
                }
        }
        .tabItem { Label(title, systemImage: icon) }
        .tag(tab)
    }
}

/// Maps a customer drill-down route to its destination view.
struct CustomerRouteView: View {
    @EnvironmentObject private var container: ServiceContainer
    let route: CustomerRoute

    var body: some View {
        switch route {
        case .serviceDetail(let id):
            ServiceDetailView(serviceId: id, container: container)
        case .providerProfile(let id):
            ProviderProfileView(providerId: id, container: container)
        case .bookingDetail(let id):
            BookingDetailView(bookingId: id, container: container)
        case .conversation(let id):
            ConversationView(conversationId: id, container: container)
        case .categoryServices(let categoryId):
            ServiceListView(categoryId: categoryId, container: container)
        case .serviceReviews(let serviceId):
            ReviewsListView(serviceId: serviceId, container: container)
        case .favorites:
            FavoritesView(container: container)
        case .recentlyViewed:
            RecentlyViewedView(container: container)
        case .becomeProvider:
            BecomeProviderView()
        }
    }
}