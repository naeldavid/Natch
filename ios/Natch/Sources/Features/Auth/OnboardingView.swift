import SwiftUI

struct OnboardingView: View {
    @EnvironmentObject var authService: AuthService
    @EnvironmentObject var userDefaults: UserDefaultsService
    @State private var currentPage = 0
    @State private var isAnimating = false
    
    private let pages: [OnboardingPage] = [
        OnboardingPage(
            icon: AppIcon.onboarding1,
            title: "Bienvenue sur Natch",
            description: "Trouvez les meilleurs prestataires de services près de chez vous : plomberie, ménage, électricité, coiffure, et bien plus."
        ),
        OnboardingPage(
            icon: AppIcon.onboarding2,
            title: "Des prestataires vérifiés",
            description: "Tous nos prestataires sont vérifiés et notés par la communauté. Choisissez en toute confiance."
        ),
        OnboardingPage(
            icon: AppIcon.onboarding3,
            title: "Paiement sécurisé",
            description: "Payez en ligne en toute sécurité via Orange Money, Wave ou carte bancaire. Le prestataire est payé automatiquement après la prestation."
        )
    ]
    
    var body: some View {
        ZStack {
            Color.background.ignoresSafeArea()
            
            VStack(spacing: 0) {
                // Pages
                TabView(selection: $currentPage) {
                    ForEach(pages.indices, id: \.self) { index in
                        OnboardingPageView(page: pages[index])
                            .tag(index)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                .animation(.easeInOut(duration: 0.3), value: currentPage)
                
                // Page indicators
                HStack(spacing: Spacing.sm) {
                    ForEach(pages.indices, id: \.self) { index in
                        Circle()
                            .fill(index == currentPage ? Color.primary : Color.border)
                            .frame(width: index == currentPage ? 12 : 8, height: index == currentPage ? 12 : 8)
                            .animation(.spring(response: 0.3, dampingFraction: 0.7), value: currentPage)
                    }
                }
                .padding(.vertical, Spacing.lg)
                
                // Action buttons
                VStack(spacing: Spacing.md) {
                    if currentPage == pages.count - 1 {
                        Button("Commencer") {
                            completeOnboarding()
                        }
                        .primaryButton()
                        .padding(.horizontal, Spacing.xxl)
                        
                        Button("Se connecter") {
                            authService.authState = .unauthenticated // Will show auth flow
                        }
                        .tertiaryButton()
                    } else {
                        Button("Suivant") {
                            withAnimation {
                                currentPage += 1
                            }
                        }
                        .primaryButton()
                        .padding(.horizontal, Spacing.xxl)
                        
                        Button("Ignorer") {
                            completeOnboarding()
                        }
                        .tertiaryButton()
                    }
                }
                .padding(.bottom, Spacing.huge)
            }
        }
    }
    
    private func completeOnboarding() {
        userDefaults.hasSeenOnboarding = true
        // Auth state will handle showing login/register
    }
}

struct OnboardingPage {
    let icon: String
    let title: String
    let description: String
}

struct OnboardingPageView: View {
    let page: OnboardingPage
    @State private var isVisible = false
    
    var body: some View {
        VStack(spacing: Spacing.xl) {
            Spacer()
            
            Image.system(page.icon, size: 100)
                .foregroundColor(.primary)
                .padding(Spacing.xl)
                .background(Color.primaryLight)
                .clipShape(Circle())
                .scaleEffect(isVisible ? 1.0 : 0.8)
                .opacity(isVisible ? 1.0 : 0.0)
            
            VStack(spacing: Spacing.md) {
                Text(page.title)
                    .nTitle2()
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                    .opacity(isVisible ? 1.0 : 0.0)
                    .offset(y: isVisible ? 0 : 20)
                
                Text(page.description)
                    .nBody()
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, Spacing.xxl)
                    .opacity(isVisible ? 1.0 : 0.0)
                    .offset(y: isVisible ? 0 : 20)
            }
            
            Spacer()
            Spacer()
        }
        .padding(.horizontal, Spacing.screenPadding)
        .onAppear {
            withAnimation(.spring(response: 0.6, dampingFraction: 0.8).delay(0.1)) {
                isVisible = true
            }
        }
    }
}