import SwiftUI
import AuthenticationServices

/// "Sign in with Apple" button. On completion it extracts the Apple identity
/// token (which carries the email claim) and the user's name, then hands them
/// to the async handler so the backend can verify the token against Apple's
/// JWKS and create/sign in the account.
struct AppleSignInButton: View {
    let onSignIn: (String, String?, String?) async -> Void

    var body: some View {
        SignInWithAppleButton(
            .signIn,
            onRequest: { request in
                request.requestedScopes = [.fullName, .email]
            },
            onCompletion: { result in
                switch result {
                case .success(let authorization):
                    guard
                        let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                        let identityData = credential.identityToken,
                        let identityToken = String(data: identityData, encoding: .utf8)
                    else { return }
                    let givenName = credential.fullName?.givenName
                    let familyName = credential.fullName?.familyName
                    Task { await onSignIn(identityToken, givenName, familyName) }
                case .failure:
                    break
                }
            }
        )
        .signInWithAppleButtonStyle(.black)
        .clipShape(RoundedRectangle(cornerRadius: CornerRadius.sm))
        .accessibilityLabel("Se connecter avec Apple")
    }
}