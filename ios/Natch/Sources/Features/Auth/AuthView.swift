import SwiftUI
import AuthenticationServices

struct AuthView: View {
    @EnvironmentObject var authService: AuthService
    @EnvironmentObject var router: AppRouter
    @State private var mode: AuthMode = .login
    @State private var email = ""
    @State private var password = ""
    @State private var confirmPassword = ""
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    @FocusState private var focusedField: Field?
    
    enum Field: Hashable {
        case email, password, confirmPassword, firstName, lastName, phone
    }
    
    enum AuthMode: Hashable {
        case login
        case register
        case forgotPassword
        case resetPassword(String)
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: Spacing.xl) {
                        // Header
                        VStack(spacing: Spacing.md) {
                            Image("AppIcon")
                                .resizable()
                                .frame(width: 80, height: 80)
                                .clipShape(RoundedRectangle(cornerRadius: CornerRadius.lg))
                            
                            Text(mode == .login ? "Bon retour" : "Créer un compte")
                                .nTitle2()
                                .foregroundColor(.textPrimary)
                            
                            Text(mode == .login
                                ? "Connectez-vous pour accéder à votre espace"
                                : "Rejoignez des milliers d'utilisateurs satisfaits")
                                .nBody()
                                .foregroundColor(.textSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .padding(.top, Spacing.xxl)
                        
                        // Form
                        VStack(spacing: Spacing.lg) {
                            if mode == .register {
                                registerForm
                            } else if case .resetPassword = mode {
                                resetPasswordForm
                            } else {
                                loginForm
                            }
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                        
                        // Error message
                        if let error = errorMessage {
                            HStack {
                                Image.system("exclamationmark.circle.fill", size: IconSize.sm)
                                Text(error)
                                    .nFootnote()
                            }
                            .foregroundColor(.error)
                            .padding(Spacing.md)
                            .background(Color.errorLight)
                            .cornerRadius(CornerRadius.sm)
                            .padding(.horizontal, Spacing.screenPadding)
                        }
                        
                        // Submit button
                        Button(action: submit) {
                            if isLoading {
                                ProgressView()
                                    .progressViewStyle(CircularProgressViewStyle(tint: .textInverse))
                            } else {
                                Text(buttonTitle)
                                    .fontWeight(.semibold)
                            }
                        }
                        .primaryButton(isLoading: isLoading)
                        .padding(.horizontal, Spacing.screenPadding)
                        .disabled(isLoading)
                        
                        // Divider
                        if mode == .login {
                            HStack {
                                Rectangle()
                                    .fill(Color.border)
                                    .frame(height: 1)
                                Text("ou")
                                    .nCaption1()
                                    .foregroundColor(.textTertiary)
                                Rectangle()
                                    .fill(Color.border)
                                    .frame(height: 1)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            // Apple Sign In
                            SignInWithAppleButton(
                                onRequest: { request in
                                    request.requestedScopes = [.fullName, .email]
                                },
                                onCompletion: { result in
                                    handleAppleSignIn(result)
                                }
                            )
                            .signInWithAppleButtonStyle(.black)
                            .frame(height: 48)
                            .cornerRadius(CornerRadius.sm)
                            .padding(.horizontal, Spacing.screenPadding)
                            .disabled(isLoading)
                        }
                        
                        // Switch mode
                        HStack {
                            Text(mode == .login ? "Pas encore de compte ?" : "Déjà un compte ?")
                                .nBody()
                                .foregroundColor(.textSecondary)
                            
                            Button(mode == .login ? "S'inscrire" : "Se connecter") {
                                switchMode()
                            }
                            .foregroundColor(.primary)
                            .fontWeight(.semibold)
                        }
                        .padding(.bottom, Spacing.huge)
                    }
                }
                .scrollDismissesKeyboard(.interactively)
            }
            .navigationBarHidden(true)
            .hideKeyboardOnTap()
        }
        .loadingOverlay(isLoading)
    }
    
    @ViewBuilder
    private var loginForm: some View {
        FormField(label: "Email", isRequired: true) {
            TextField("votre@email.com", text: $email)
                .textFieldStyle(StandardTextFieldStyle())
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .autocapitalization(.none)
                .focused($focusedField, equals: .email)
                .submitLabel(.next)
        }
        
        FormField(label: "Mot de passe", isRequired: true) {
            SecureFieldWithToggle(
                text: $password,
                placeholder: "••••••••",
                label: "Mot de passe"
            )
            .focused($focusedField, equals: .password)
            .submitLabel(.done)
        }
        
        Button("Mot de passe oublié ?") {
            mode = .forgotPassword
        }
        .foregroundColor(.primary)
        .font(.nFootnote)
        .frame(maxWidth: .infinity, alignment: .trailing)
    }
    
    @ViewBuilder
    private var registerForm: some View {
        FormField(label: "Prénom", isRequired: true) {
            TextField("Jean", text: $firstName)
                .textFieldStyle(StandardTextFieldStyle())
                .textContentType(.givenName)
                .focused($focusedField, equals: .firstName)
                .submitLabel(.next)
        }
        
        FormField(label: "Nom", isRequired: true) {
            TextField("Dupont", text: $lastName)
                .textFieldStyle(StandardTextFieldStyle())
                .textContentType(.familyName)
                .focused($focusedField, equals: .lastName)
                .submitLabel(.next)
        }
        
        FormField(label: "Email", isRequired: true) {
            TextField("votre@email.com", text: $email)
                .textFieldStyle(StandardTextFieldStyle())
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .autocapitalization(.none)
                .focused($focusedField, equals: .email)
                .submitLabel(.next)
        }
        
        FormField(label: "Téléphone (optionnel)", isRequired: false) {
            TextField("+221 77 123 45 67", text: $phone)
                .textFieldStyle(StandardTextFieldStyle())
                .textContentType(.telephoneNumber)
                .keyboardType(.phonePad)
                .focused($focusedField, equals: .phone)
                .submitLabel(.next)
                .onChange(of: phone) { _, newValue in
                    phone = newValue.formattedSenegalPhone
                }
        }
        
        FormField(label: "Mot de passe", isRequired: true) {
            SecureFieldWithToggle(
                text: $password,
                placeholder: "Au moins 8 caractères",
                label: "Mot de passe"
            )
            .focused($focusedField, equals: .password)
            .submitLabel(.next)
        }
        
        FormField(label: "Confirmer le mot de passe", isRequired: true) {
            SecureFieldWithToggle(
                text: $confirmPassword,
                placeholder: "••••••••",
                label: "Confirmer"
            )
            .focused($focusedField, equals: .confirmPassword)
            .submitLabel(.done)
        }
    }
    
    @ViewBuilder
    private var resetPasswordForm: some View {
        FormField(label: "Nouveau mot de passe", isRequired: true) {
            SecureFieldWithToggle(
                text: $password,
                placeholder: "Au moins 8 caractères",
                label: "Mot de passe"
            )
            .focused($focusedField, equals: .password)
            .submitLabel(.next)
        }
        
        FormField(label: "Confirmer le mot de passe", isRequired: true) {
            SecureFieldWithToggle(
                text: $confirmPassword,
                placeholder: "••••••••",
                label: "Confirmer"
            )
            .focused($focusedField, equals: .confirmPassword)
            .submitLabel(.done)
        }
    }
    
    private var buttonTitle: String {
        switch mode {
        case .login: return "Se connecter"
        case .register: return "Créer mon compte"
        case .forgotPassword: return "Envoyer le lien"
        case .resetPassword: return "Réinitialiser"
        }
    }
    
    private func submit() {
        Task {
            isLoading = true
            errorMessage = nil
            
            do {
                switch mode {
                case .login:
                    try await authService.login(LoginRequest(email: email, password: password))
                case .register:
                    guard password == confirmPassword else {
                        throw ValidationError("Les mots de passe ne correspondent pas")
                    }
                    try await authService.register(RegisterRequest(
                        email: email,
                        password: password,
                        firstName: firstName,
                        lastName: lastName,
                        phone: phone.isEmpty ? nil : phone,
                        role: .customer
                    ))
                case .forgotPassword:
                    try await authService.requestPasswordReset(email)
                    errorMessage = "Un lien de réinitialisation a été envoyé à votre email"
                    mode = .login
                    return
                case .resetPassword(let token):
                    guard password == confirmPassword else {
                        throw ValidationError("Les mots de passe ne correspondent pas")
                    }
                    try await authService.confirmPasswordReset(PasswordResetConfirm(token: token, password: password))
                }
            } catch {
                errorMessage = error.localizedDescription
            }
            
            isLoading = false
        }
    }
    
    private func switchMode() {
        withAnimation(.easeInOut(duration: 0.3)) {
            switch mode {
            case .login: mode = .register
            case .register: mode = .login
            case .forgotPassword: mode = .login
            case .resetPassword: mode = .login
            }
        }
    }
    
    private func handleAppleSignIn(_ result: Result<ASAuthorization, Error>) {
        Task {
            isLoading = true
            errorMessage = nil
            
            do {
                switch result {
                case .success(let authorization):
                    if let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                       let identityToken = credential.identityToken,
                       let tokenString = String(data: identityToken, encoding: .utf8) {
                        
                        let fullName = credential.fullName
                        try await authService.signInWithApple(AppleSignInRequest(
                            identityToken: tokenString,
                            authorizationCode: credential.authorizationCode.flatMap { String(data: $0, encoding: .utf8) },
                            fullName: fullName
                        ))
                    }
                case .failure(let error):
                    if (error as? ASAuthorizationError)?.code != .canceled {
                        errorMessage = "Échec de la connexion Apple"
                    }
                }
            } catch {
                errorMessage = error.localizedDescription
            }
            
            isLoading = false
        }
    }
}

struct ValidationError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}