import SwiftUI

/// App router for navigation
@MainActor
final class AppRouter: ObservableObject {
    @Published var customerPath = NavigationPath()
    @Published var providerPath = NavigationPath()
    @Published var selectedTab: Tab = .home
    @Published var presentedSheet: SheetDestination?
    @Published var presentedFullScreen: FullScreenDestination?
    
    enum Tab: Hashable {
        case home
        case explore
        case bookings
        case messages
        case profile
        
        // Provider tabs
        case dashboard
        case services
        case calendar
        case earnings
    }
    
    enum CustomerDestination: Hashable {
        case serviceDetail(String)
        case providerProfile(String)
        case bookingFlow(BookingFlowStep)
        case bookingDetail(String)
        case searchResults(ServiceSearchParams)
        case categoryDetail(String)
        case favorites
        case recentlyViewed
        case messages
        case conversation(String)
        case profile
        case addresses
        case addAddress
        case editAddress(String)
        case settings
        case notifications
        case support
    }
    
    enum ProviderDestination: Hashable {
        case serviceDetail(String)
        case createService
        case editService(String)
        case availability
        case addWeeklyAvailability
        case editWeeklyAvailability(String)
        case addUnavailableDates
        case bookingDetail(String)
        case earnings
        case payouts
        case payoutDetail(String)
        case verification
        case paymentAccount
        case messages
        case conversation(String)
        case reviews
        case profile
        case settings
    }
    
    enum BookingFlowStep: Hashable {
        case selectOptions
        case selectDateTime
        case selectAddress
        case review
        case payment
        case confirmation
    }
    
    enum SheetDestination: Hashable, Identifiable {
        case filter(ServiceSearchParams)
        case sort
        case share(Service)
        case report(String, String) // type, id
        case bookingAction(Booking, BookingAction)
        case datePicker(Date, (Date) -> Void)
        case timePicker(Date, (Date) -> Void)
        case imagePicker
        case camera
        case documentPicker
        
        var id: String {
            switch self {
            case .filter: return "filter"
            case .sort: return "sort"
            case .share: return "share"
            case .report(let type, let id): return "report_\(type)_\(id)"
            case .bookingAction(let booking, let action): return "action_\(booking.id)_\(action)"
            case .datePicker: return "datePicker"
            case .timePicker: return "timePicker"
            case .imagePicker: return "imagePicker"
            case .camera: return "camera"
            case .documentPicker: return "documentPicker"
            }
        }
    }
    
    enum FullScreenDestination: Hashable, Identifiable {
        case onboarding
        case auth(AuthMode)
        case bookingFlow(Service, BookingFlowStep)
        case serviceCreation
        case serviceEdit(String)
        case imageViewer([URL], Int)
        
        var id: String {
            switch self {
            case .onboarding: return "onboarding"
            case .auth(let mode): return "auth_\(mode)"
            case .bookingFlow(let service, let step): return "booking_\(service.id)_\(step)"
            case .serviceCreation: return "create_service"
            case .serviceEdit(let id): return "edit_service_\(id)"
            case .imageViewer(let urls, let index): return "images_\(urls.map { $0.absoluteString }.joined())_\(index)"
            }
        }
    }
    
    enum AuthMode: Hashable {
        case login
        case register
        case forgotPassword
        case resetPassword(String)
    }
    
    enum BookingAction: Hashable {
        case cancel
        case reschedule
        case contact
        case complete
        case review
    }
    
    // MARK: - Navigation Methods
    
    func navigateToServiceDetail(_ serviceId: String, isProvider: Bool = false) {
        if isProvider {
            providerPath.append(ProviderDestination.serviceDetail(serviceId))
        } else {
            customerPath.append(CustomerDestination.serviceDetail(serviceId))
        }
    }
    
    func navigateToBookingFlow(_ service: Service, step: BookingFlowStep = .selectOptions) {
        presentedFullScreen = .bookingFlow(service, step)
    }
    
    func dismissSheet() {
        presentedSheet = nil
    }
    
    func dismissFullScreen() {
        presentedFullScreen = nil
    }
    
    func popToRoot(isProvider: Bool = false) {
        if isProvider {
            providerPath = NavigationPath()
        } else {
            customerPath = NavigationPath()
        }
    }
    
    func switchToTab(_ tab: Tab) {
        selectedTab = tab
    }
}

// MARK: - Environment Key

struct AppRouterKey: EnvironmentKey {
    static let defaultValue = AppRouter()
}

extension EnvironmentValues {
    var appRouter: AppRouter {
        get { self[AppRouterKey.self] }
        set { self[AppRouterKey.self] = newValue }
    }
}