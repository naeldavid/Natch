import SwiftUI
import Supabase

@main
struct NatchApp: App {
    @StateObject private var container = ServiceContainer.shared
    @StateObject private var router = AppRouter()
    @StateObject private var authService: AuthService
    
    init() {
        // Initialize services
        let container = ServiceContainer.shared
        _authService = StateObject(wrappedValue: container.authService)
    }
    
    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(container)
                .environmentObject(router)
                .environmentObject(authService)
                .preferredColorScheme(.light) // Support both, default light
                .accentColor(.primary)
        }
    }
}

/// Root view handling authentication state
struct RootView: View {
    @EnvironmentObject var authService: AuthService
    @EnvironmentObject var router: AppRouter
    
    var body: some View {
        Group {
            switch authService.authState {
            case .checking:
                SplashView()
            case .authenticated(let user):
                MainTabView(user: user)
            case .unauthenticated:
                OnboardingView()
            case .error(let message):
                ErrorView(message: message) {
                    Task { await authService.checkExistingSession() }
                }
            }
        }
        .animation(.easeInOut(duration: 0.3), value: authService.authState)
    }
}

/// Splash screen
struct SplashView: View {
    @State private var isAnimating = false
    
    var body: some View {
        ZStack {
            Color.background.ignoresSafeArea()
            
            VStack(spacing: Spacing.lg) {
                Image("AppIcon")
                    .resizable()
                    .frame(width: 120, height: 120)
                    .clipShape(RoundedRectangle(cornerRadius: CornerRadius.lg))
                    .scaleEffect(isAnimating ? 1.0 : 0.8)
                    .opacity(isAnimating ? 1.0 : 0.0)
                
                Text("Natch")
                    .nLargeTitle()
                    .foregroundColor(.textPrimary)
                    .opacity(isAnimating ? 1.0 : 0.0)
                
                Text("Votre marketplace de services")
                    .nBody()
                    .foregroundColor(.textSecondary)
                    .opacity(isAnimating ? 1.0 : 0.0)
                
                ProgressView()
                    .scaleEffect(1.2)
                    .padding(.top, Spacing.xl)
            }
        }
        .onAppear {
            withAnimation(.spring(response: 0.6, dampingFraction: 0.8)) {
                isAnimating = true
            }
        }
    }
}

/// Error view
struct ErrorView: View {
    let message: String
    let retry: () -> Void
    
    var body: some View {
        VStack(spacing: Spacing.lg) {
            Image.system("exclamationmark.triangle.fill", size: 64)
                .foregroundColor(.error)
            
            Text("Une erreur est survenue")
                .nTitle2()
                .foregroundColor(.textPrimary)
            
            Text(message)
                .nBody()
                .foregroundColor(.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, Spacing.xxl)
            
            Button("Réessayer", action: retry)
                .primaryButton()
                .padding(.horizontal, Spacing.xxl)
        }
        .padding(Spacing.huge)
        .background(Color.background)
    }
}