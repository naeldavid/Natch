import SwiftUI

/// Entry screen when unauthenticated: onboarding (first launch) then the
/// login / register / password-reset form.
struct AuthFlowView: View {
    @StateObject private var viewModel: AuthViewModel
    @AppStorage("natch_hasSeenOnboarding") private var hasSeenOnboarding = false

    init(container: ServiceContainer) {
        _viewModel = StateObject(wrappedValue: AuthViewModel(container: container))
    }

    var body: some View {
        Group {
            if !hasSeenOnboarding {
                OnboardingView(
                    onStart: {
                        withAnimation { hasSeenOnboarding = true }
                    },
                    onLogin: {
                        viewModel.switchMode(.login)
                        withAnimation { hasSeenOnboarding = true }
                    }
                )
            } else {
                AuthFormView(viewModel: viewModel)
            }
        }
    }
}

// MARK: - Onboarding

struct OnboardingView: View {
    var onStart: () -> Void
    var onLogin: () -> Void

    private let pages: [(symbol: String, title: String, body: String)] = [
        ("sparkles", "Bienvenue sur Natch", "Trouvez des prestataires de confiance près de chez vous, partout au Sénégal."),
        ("checkmark.seal", "Des professionnels vérifiés", "Chaque prestataire est vérifié par notre équipe avant d'exercer sur la plateforme."),
        ("creditcard", "Réservsez et payez en toute sécurité", "Réservez en quelques taps et payez via Orange Money, Wave ou carte — en FCFA."),
    ]

    @State private var page = 0

    var body: some View {
        VStack {
            TabView(selection: $page) {
                ForEach(0..<pages.count, id: \.self) { index in
                    OnboardingPage(
                        symbol: pages[index].symbol,
                        title: pages[index].title,
                        message: pages[index].body
                    )
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            // Page dots
            HStack(spacing: Spacing.sm) {
                ForEach(0..<pages.count, id: \.self) { index in
                    Circle()
                        .fill(index == page ? Color.brand : Color.border)
                        .frame(width: 8, height: 8)
                }
            }
            .padding(.bottom, Spacing.xl)

            VStack(spacing: Spacing.md) {
                NatchButton(page == pages.count - 1 ? "Commencer" : "Suivant", action: next)
                Button(action: onLogin) {
                    Text("J'ai déjà un compte")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.bottom, Spacing.xl)
        }
        .background(Color.background.ignoresSafeArea())
    }

    private func next() {
        if page < pages.count - 1 {
            withAnimation { page += 1 }
        } else {
            onStart()
        }
    }
}

struct OnboardingPage: View {
    let symbol: String
    let title: String
    let message: String

    var body: some View {
        VStack(spacing: Spacing.xl) {
            Spacer()
            ZStack {
                Circle()
                    .fill(Color.brandLight)
                    .frame(width: 160, height: 160)
                Image.nSymbol(symbol, size: 64)
                    .foregroundColor(.brand)
            }
            VStack(spacing: Spacing.md) {
                Text(title)
                    .font(.nTitle1)
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                Text(message)
                    .font(.nBody)
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, Spacing.xxl)
            Spacer()
            Spacer()
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Auth form

struct AuthFormView: View {
    @ObservedObject var viewModel: AuthViewModel
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                header

                if viewModel.mode == .resetSent {
                    resetSentView
                } else {
                    formFields
                    if let error = viewModel.error {
                        ErrorBanner(message: error.errorDescription ?? "Erreur")
                    }
                    NatchButton(
                        submitTitle,
                        isLoading: viewModel.isLoading,
                        action: { Task { await viewModel.submit() } }
                    )
                    footerLinks
                    if viewModel.mode != .forgotPassword {
                        appleSection
                    }
                }
            }
            .padding(Spacing.screenPadding)
        }
        .background(Color.background.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            ZStack {
                RoundedRectangle(cornerRadius: CornerRadius.md)
                    .fill(Color.brand)
                    .frame(width: 56, height: 56)
                Text("N").font(.system(size: 30, weight: .bold)).foregroundColor(.textInverse)
            }
            .padding(.bottom, Spacing.sm)

            Text(titleText)
                .font(.nTitle1)
                .foregroundColor(.textPrimary)
            Text(subtitleText)
                .font(.nBody)
                .foregroundColor(.textSecondary)
        }
        .padding(.top, Spacing.xxl)
    }

    private var titleText: String {
        switch viewModel.mode {
        case .login: return "Connexion"
        case .register: return "Créer un compte"
        case .forgotPassword: return "Mot de passe oublié"
        case .resetSent: return "Vérifiez votre email"
        }
    }

    private var subtitleText: String {
        switch viewModel.mode {
        case .login: return "Heureux de vous revoir sur Natch"
        case .register: return "Rejoignez la marketplace de services du Sénégal"
        case .forgotPassword: return "Nous vous enverrons un lien de réinitialisation"
        case .resetSent: return "Un lien de réinitialisation a été envoyé"
        }
    }

    private var formFields: some View {
        VStack(spacing: Spacing.md) {
            if viewModel.mode == .register {
                HStack(spacing: Spacing.md) {
                    NatchTextField(title: "Prénom", text: $viewModel.firstName, placeholder: "Awa", error: viewModel.fieldErrors["firstName"])
                    NatchTextField(title: "Nom", text: $viewModel.lastName, placeholder: "Diallo", error: viewModel.fieldErrors["lastName"])
                }
            }

            NatchTextField(
                title: "Email",
                text: $viewModel.email,
                placeholder: "vous@exemple.sn",
                keyboard: .emailAddress,
                error: viewModel.fieldErrors["email"],
                autocapitalization: .never
            )

            if viewModel.mode == .login || viewModel.mode == .register {
                NatchTextField(
                    title: "Mot de passe",
                    text: $viewModel.password,
                    placeholder: "8 caractères minimum",
                    error: viewModel.fieldErrors["password"],
                    secure: true,
                    autocapitalization: .never
                )
            }

            if viewModel.mode == .register {
                NatchTextField(
                    title: "Téléphone (optionnel)",
                    text: $viewModel.phone,
                    placeholder: "+221 XX XXX XXX XXX",
                    keyboard: .phonePad,
                    autocapitalization: .never
                )
                NatchTextField(
                    title: "Confirmer le mot de passe",
                    text: $viewModel.confirmPassword,
                    placeholder: "••••••••",
                    error: viewModel.fieldErrors["confirmPassword"],
                    secure: true,
                    autocapitalization: .never
                )
            }
        }
    }

    private var resetSentView: some View {
        VStack(spacing: Spacing.lg) {
            Image.nSymbol("envelope.open.fill", size: 56)
                .foregroundColor(.success)
            Text("Nous avons envoyé un lien de réinitialisation à **\(viewModel.email)**.\nSuivez le lien dans l'email pour choisir un nouveau mot de passe.")
                .nBody
                .foregroundColor(.textSecondary)
                .multilineTextAlignment(.center)
            NatchButton("Retour à la connexion", style: .secondary) {
                viewModel.switchMode(.login)
            }
        }
        .padding(.vertical, Spacing.xl)
    }

    private var submitTitle: String {
        switch viewModel.mode {
        case .login: return "Se connecter"
        case .register: return "Créer mon compte"
        case .forgotPassword: return "Envoyer le lien"
        case .resetSent: return "Continuer"
        }
    }

    private var footerLinks: some View {
        VStack(spacing: Spacing.md) {
            if viewModel.mode == .login {
                Button("Mot de passe oublié ?") {
                    viewModel.switchMode(.forgotPassword)
                }
                .font(.nFootnote)
                .foregroundColor(.brand)
            }

            HStack(spacing: 4) {
                Text(viewModel.mode == .login ? "Pas encore de compte ?" : "Déjà inscrit ?")
                    .font(.nFootnote)
                    .foregroundColor(.textSecondary)
                Button(viewModel.mode == .login ? "S'inscrire" : "Se connecter") {
                    viewModel.switchMode(viewModel.mode == .login ? .register : .login)
                }
                .font(.nFootnote)
                .fontWeight(.semibold)
                .foregroundColor(.brand)
            }

            if viewModel.mode == .forgotPassword {
                Button("Retour") { viewModel.switchMode(.login) }
                    .font(.nFootnote)
                    .foregroundColor(.textSecondary)
            }
        }
    }

    private var appleSection: some View {
        VStack(spacing: Spacing.md) {
            HStack {
                Rectangle().fill(Color.border).frame(height: 1)
                Text("ou").font(.nCaption1).foregroundColor(.textTertiary)
                Rectangle().fill(Color.border).frame(height: 1)
            }
            AppleSignInButton { identityToken, givenName, familyName in
                Task { await viewModel.signInWithApple(identityToken: identityToken, givenName: givenName, familyName: familyName) }
            }
            .frame(height: 50)
        }
    }
}

struct ErrorBanner: View {
    let message: String
    var body: some View {
        HStack(spacing: Spacing.sm) {
            Image.nSymbol("exclamationmark.circle.fill", size: 16)
            Text(message)
                .nFootnote
        }
        .foregroundColor(.error)
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.errorLight)
        .nClip(CornerRadius.sm)
    }
}