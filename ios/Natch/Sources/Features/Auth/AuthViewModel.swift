import Foundation
import SwiftUI

/// Drives the onboarding → login/register/password-reset flow.
@MainActor
final class AuthViewModel: ObservableObject {
    enum Mode: Equatable {
        case login
        case register
        case forgotPassword
        case resetSent
    }

    @Published var mode: Mode = .login
    @Published var email = ""
    @Published var password = ""
    @Published var confirmPassword = ""
    @Published var firstName = ""
    @Published var lastName = ""
    @Published var phone = ""

    @Published var isLoading = false
    @Published var error: APIError?
    @Published var fieldErrors: [String: String] = [:]
    @Published var infoMessage: String?

    private let container: ServiceContainer

    init(container: ServiceContainer) {
        self.container = container
    }

    // MARK: - Validation

    private func validate() -> Bool {
        fieldErrors = [:]
        var valid = true

        let trimmedEmail = email.trimmingCharacters(in: .whitespaces)
        if trimmedEmail.isEmpty || !trimmedEmail.contains("@") || !trimmedEmail.contains(".") {
            fieldErrors["email"] = "Adresse email invalide"
            valid = false
        }

        if mode == .register {
            if firstName.trimmingCharacters(in: .whitespaces).isEmpty {
                fieldErrors["firstName"] = "Prénom requis"
                valid = false
            }
            if lastName.trimmingCharacters(in: .whitespaces).isEmpty {
                fieldErrors["lastName"] = "Nom requis"
                valid = false
            }
        }

        if mode == .login || mode == .register {
            if password.count < 8 {
                fieldErrors["password"] = "8 caractères minimum"
                valid = false
            }
        }

        if mode == .register && confirmPassword != password {
            fieldErrors["confirmPassword"] = "Les mots de passe ne correspondent pas"
            valid = false
        }

        return valid
    }

    // MARK: - Actions

    func submit() async {
        error = nil
        infoMessage = nil

        switch mode {
        case .forgotPassword:
            await requestPasswordReset()
        case .resetSent:
            mode = .login
        case .login:
            guard validate() else { return }
            await performLogin()
        case .register:
            guard validate() else { return }
            await performRegister()
        }
    }

    private func performLogin() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let result = try await container.auth.login(
                LoginInput(email: email.trimmingCharacters(in: .whitespaces), password: password)
            )
            container.handleAuthResult(result)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    private func performRegister() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let result = try await container.auth.register(
                RegisterInput(
                    email: email.trimmingCharacters(in: .whitespaces),
                    password: password,
                    firstName: firstName.trimmingCharacters(in: .whitespaces),
                    lastName: lastName.trimmingCharacters(in: .whitespaces),
                    phone: phone.trimmingCharacters(in: .whitespaces).isEmpty ? nil : phone
                )
            )
            container.handleAuthResult(result)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    private func requestPasswordReset() async {
        isLoading = true
        defer { isLoading = false }
        do {
            try await container.auth.requestPasswordReset(email.trimmingCharacters(in: .whitespaces))
            mode = .resetSent
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func signInWithApple(identityToken: String, givenName: String?, familyName: String?) async {
        error = nil
        isLoading = true
        defer { isLoading = false }
        do {
            var name: AppleSignInInput.FullName?
            if givenName != nil || familyName != nil {
                name = AppleSignInInput.FullName(givenName: givenName, familyName: familyName)
            }
            let result = try await container.auth.signInWithApple(
                AppleSignInInput(identityToken: identityToken, authorizationCode: nil, fullName: name)
            )
            container.handleAuthResult(result)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    // MARK: - Mode switching

    func switchMode(_ newMode: Mode) {
        mode = newMode
        error = nil
        fieldErrors = [:]
        infoMessage = nil
        password = ""
        confirmPassword = ""
    }
}