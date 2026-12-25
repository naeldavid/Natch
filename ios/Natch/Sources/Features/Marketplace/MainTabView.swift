import SwiftUI

struct MainTabView: View {
    let user: User
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var marketplaceService: MarketplaceService
    @StateObject private var bookingService: BookingService
    @StateObject private var messagingService: MessagingService
    @StateObject private var notificationService: NotificationService
    @StateObject private var profileService: ProfileService
    
    init(user: User) {
        self.user = user
        let container = ServiceContainer.shared
        _marketplaceService = StateObject(wrappedValue: container.marketplaceService)
        _bookingService = StateObject(wrappedValue: container.bookingService)
        _messagingService = StateObject(wrappedValue: container.messagingService)
        _notificationService = StateObject(wrappedValue: container.notificationService)
        _profileService = StateObject(wrappedValue: container.profileService)
    }
    
    var body: some View {
        TabView(selection: $router.selectedTab) {
            // Home
            NavigationStack(path: $router.customerPath) {
                HomeView()
                    .navigationDestination(for: AppRouter.CustomerDestination.self) { destination in
                        customerDestination(destination)
                    }
            }
            .tabItem {
                Label("Accueil", systemImage: AppIcon.home)
            }
            .tag(AppRouter.Tab.home)
            
            // Explore
            NavigationStack(path: $router.customerPath) {
                ExploreView()
                    .navigationDestination(for: AppRouter.CustomerDestination.self) { destination in
                        customerDestination(destination)
                    }
            }
            .tabItem {
                Label("Explorer", systemImage: AppIcon.explore)
            }
            .tag(AppRouter.Tab.explore)
            
            // Bookings
            NavigationStack(path: $router.customerPath) {
                BookingsView()
                    .navigationDestination(for: AppRouter.CustomerDestination.self) { destination in
                        customerDestination(destination)
                    }
            }
            .tabItem {
                Label("Réservations", systemImage: AppIcon.bookings)
            }
            .tag(AppRouter.Tab.bookings)
            .badge(bookingService.customerBookings.filter { $0.status == .pending }.count > 0 ? 
                   "\(bookingService.customerBookings.filter { $0.status == .pending }.count)" : nil)
            
            // Messages
            NavigationStack(path: $router.customerPath) {
                MessagesView()
                    .navigationDestination(for: AppRouter.CustomerDestination.self) { destination in
                        customerDestination(destination)
                    }
            }
            .tabItem {
                Label("Messages", systemImage: AppIcon.messages)
            }
            .tag(AppRouter.Tab.messages)
            .badge(messagingService.unreadCount > 0 ? "\(messagingService.unreadCount)" : nil)
            
            // Profile
            NavigationStack(path: $router.customerPath) {
                ProfileView()
                    .navigationDestination(for: AppRouter.CustomerDestination.self) { destination in
                        customerDestination(destination)
                    }
            }
            .tabItem {
                Label("Profil", systemImage: AppIcon.profile)
            }
            .tag(AppRouter.Tab.profile)
        }
        .accentColor(.primary)
        .onAppear {
            Task {
                await marketplaceService.loadHomeData()
                await bookingService.loadCustomerBookings()
                await messagingService.loadConversations()
                await notificationService.loadNotifications()
                await profileService.loadAddresses()
            }
        }
        .sheet(item: $router.presentedSheet) { sheet in
            sheetDestination(sheet)
        }
        .fullScreenCover(item: $router.presentedFullScreen) { destination in
            fullScreenDestination(destination)
        }
    }
    
    @ViewBuilder
    private func customerDestination(_ destination: AppRouter.CustomerDestination) -> some View {
        switch destination {
        case .serviceDetail(let serviceId):
            ServiceDetailView(serviceId: serviceId)
        case .providerProfile(let providerId):
            ProviderProfileView(providerId: providerId)
        case .bookingFlow(let step):
            // Would need service context
            Text("Booking flow: \(step)")
        case .bookingDetail(let bookingId):
            BookingDetailView(bookingId: bookingId)
        case .searchResults(let params):
            SearchResultsView(params: params)
        case .categoryDetail(let categoryId):
            CategoryDetailView(categoryId: categoryId)
        case .favorites:
            FavoritesView()
        case .recentlyViewed:
            RecentlyViewedView()
        case .messages:
            MessagesView()
        case .conversation(let conversationId):
            ConversationView(conversationId: conversationId)
        case .profile:
            ProfileView()
        case .addresses:
            AddressesView()
        case .addAddress:
            AddAddressView()
        case .editAddress(let addressId):
            EditAddressView(addressId: addressId)
        case .settings:
            SettingsView()
        case .notifications:
            NotificationCenterView()
        case .support:
            SupportView()
        }
    }
    
    @ViewBuilder
    private func sheetDestination(_ sheet: AppRouter.SheetDestination) -> some View {
        switch sheet {
        case .filter(let params):
            FilterSheetView(params: params)
        case .sort:
            SortSheetView()
        case .share(let service):
            ShareSheetView(service: service)
        case .report(let type, let id):
            ReportSheetView(type: type, id: id)
        case .bookingAction(let booking, let action):
            BookingActionSheet(booking: booking, action: action)
        case .datePicker(let date, let onSelect):
            DatePickerSheet(selectedDate: date, onSelect: onSelect)
        case .timePicker(let time, let onSelect):
            TimePickerSheet(selectedTime: time, onSelect: onSelect)
        case .imagePicker:
            ImagePickerSheet()
        case .camera:
            CameraSheet()
        case .documentPicker:
            DocumentPickerSheet()
        }
    }
    
    @ViewBuilder
    private func fullScreenDestination(_ destination: AppRouter.FullScreenDestination) -> some View {
        switch destination {
        case .onboarding:
            OnboardingView()
        case .auth(let mode):
            AuthView(mode: mode)
        case .bookingFlow(let service, let step):
            BookingFlowView(service: service, initialStep: step)
        case .serviceCreation:
            ServiceCreationView()
        case .serviceEdit(let serviceId):
            ServiceEditView(serviceId: serviceId)
        case .imageViewer(let urls, let index):
            ImageViewerView(urls: urls, initialIndex: index)
        }
    }
}