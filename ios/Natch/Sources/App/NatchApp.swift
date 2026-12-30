import SwiftUI

@main
struct NatchApp: App {
    @StateObject private var container = ServiceContainer.shared
    @StateObject private var router = AppRouter()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(container)
                .environmentObject(router)
                .tint(.brand)
                .preferredColorScheme(nil)
        }
    }
}

/// Top-level destination resolved from the session state and the account's
/// server-authoritative role/provider status.
enum RootExperience: Equatable {
    case splash
    case auth
    case admin
    case provider
    case customer

    static func resolve(isCheckingSession: Bool, user: User?) -> RootExperience {
        if isCheckingSession { return .splash }
        guard let user else { return .auth }
        if user.role == .admin { return .admin }
        if user.isProvider { return .provider }
        return .customer
    }
}

/// Root: decides between splash, onboarding/auth, and the authenticated
/// experience for the account's role. The backend is the sole authority for
/// roles: admins land on the admin dashboard, providers on their workspace,
/// and customers on the marketplace experience.
struct RootView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter

    private var experience: RootExperience {
        RootExperience.resolve(
            isCheckingSession: container.isCheckingSession,
            user: container.currentUser
        )
    }

    var body: some View {
        Group {
            switch experience {
            case .splash:
                SplashView()
            case .auth:
                AuthFlowView(container: container)
            case .admin:
                AdminTabView()
            case .provider:
                ProviderTabView()
            case .customer:
                MainTabView()
            }
        }
        .animation(.easeInOut(duration: 0.25), value: container.currentUser?.id)
        .task {
            // The shared instance is not exercised by unit tests (they inject
            // their own containers); skip the launch network call under XCTest
            // so the test host never reaches out to localhost.
            guard ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] == nil else { return }
            await container.bootstrap()
        }
        .sheet(item: $router.sheet) { sheet in
            SheetRouter(sheet: sheet)
        }
        .fullScreenCover(item: $router.fullScreen) { fullScreen in
            FullScreenRouter(fullScreen: fullScreen)
        }
    }
}

/// Renders the sheet requested by the router.
struct SheetRouter: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    let sheet: AppSheet

    var body: some View {
        NavigationStack {
            Group {
                switch sheet {
                case .notifications:
                    NotificationsView()
                case .editProfile:
                    EditProfileView()
                case .addresses:
                    AddressesView()
                case .settings:
                    SettingsView()
                case .support:
                    SupportView()
                case .reportReview(let reviewId):
                    ReportReviewView(reviewId: reviewId)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// Renders the full-screen cover requested by the router.
struct FullScreenRouter: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    let fullScreen: AppFullScreen

    var body: some View {
        switch fullScreen {
        case .bookingFlow(let serviceId):
            BookingFlowView(serviceId: serviceId)
        case .serviceEditor(let serviceId):
            ServiceEditorView(serviceId: serviceId)
        }
    }
}

// MARK: - Splash

struct SplashView: View {
    @State private var animate = false

    var body: some View {
        ZStack {
            Color.background.ignoresSafeArea()
            VStack(spacing: Spacing.lg) {
                ZStack {
                    RoundedRectangle(cornerRadius: CornerRadius.xl)
                        .fill(Color.brand)
                        .frame(width: 96, height: 96)
                    Text("N")
                        .font(.system(size: 52, weight: .bold))
                        .foregroundColor(.textInverse)
                }
                .scaleEffect(animate ? 1.0 : 0.85)
                .opacity(animate ? 1.0 : 0.0)

                VStack(spacing: Spacing.xs) {
                    Text("Natch")
                        .font(.nLargeTitle)
                        .foregroundColor(.textPrimary)
                    Text("Vos services, en tout confiance")
                        .font(.nBody)
                        .foregroundColor(.textSecondary)
                }
                .opacity(animate ? 1.0 : 0.0)

                ProgressView()
                    .tint(.brand)
                    .padding(.top, Spacing.xl)
                    .opacity(animate ? 1.0 : 0.0)
            }
        }
        .onAppear {
            withAnimation(.spring(response: 0.6, dampingFraction: 0.8)) {
                animate = true
            }
        }
        .accessibilityElement()
        .accessibilityLabel("Natch")
    }
}