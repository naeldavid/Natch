import Foundation
import Supabase

/// Authentication service
@MainActor
final class AuthService: ObservableObject {
    @Published private(set) var currentUser: User?
    @Published private(set) var isAuthenticated = false
    @Published private(set) var authState: AuthState = .checking
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    private let supabaseClient: SupabaseClient
    private let keychain: KeychainService
    
    enum AuthState {
        case checking
        case authenticated(User)
        case unauthenticated
        case error(String)
    }
    
    init(apiClient: APIClient, supabaseClient: SupabaseClient, keychain: KeychainService) {
        self.apiClient = apiClient
        self.supabaseClient = supabaseClient
        self.keychain = keychain
        
        // Check for existing session
        Task {
            await checkExistingSession()
        }
    }
    
    // MARK: - Session Management
    
    func checkExistingSession() async {
        authState = .checking
        
        do {
            // Try to get session from Supabase
            let session = try await supabaseClient.auth.session
            if let session = session {
                // Validate token with backend
                let user = try await fetchCurrentUser()
                self.currentUser = user
                self.isAuthenticated = true
                self.authState = .authenticated(user)
            } else {
                // Try to refresh using stored tokens
                if keychain.getRefreshToken() != nil {
                    try await refreshSession()
                } else {
                    self.authState = .unauthenticated
                }
            }
        } catch {
            // No valid session
            self.authState = .unauthenticated
        }
    }
    
    private func fetchCurrentUser() async throws -> User {
        return try await apiClient.request(
            .get("/users/me"),
            responseType: User.self
        )
    }
    
    private func refreshSession() async throws {
        let session = try await supabaseClient.auth.refreshSession()
        keychain.setAccessToken(session.accessToken)
        keychain.setRefreshToken(session.refreshToken)
        
        let user = try await fetchCurrentUser()
        self.currentUser = user
        self.isAuthenticated = true
        self.authState = .authenticated(user)
    }
    
    // MARK: - Authentication Methods
    
    func register(_ request: RegisterRequest) async throws -> User {
        errorMessage = nil
        
        let response: AuthResponse = try await apiClient.request(
            .post("/auth/register", body: try request.asDictionary()),
            responseType: AuthResponse.self
        )
        
        // Store tokens
        keychain.setAccessToken(response.session.accessToken)
        keychain.setRefreshToken(response.session.refreshToken)
        
        // Create Supabase session
        try await supabaseClient.auth.setSession(
            accessToken: response.session.accessToken,
            refreshToken: response.session.refreshToken
        )
        
        self.currentUser = response.user
        self.isAuthenticated = true
        self.authState = .authenticated(response.user)
        
        return response.user
    }
    
    func login(_ request: LoginRequest) async throws -> User {
        errorMessage = nil
        
        let response: AuthResponse = try await apiClient.request(
            .post("/auth/login", body: try request.asDictionary()),
            responseType: AuthResponse.self
        )
        
        keychain.setAccessToken(response.session.accessToken)
        keychain.setRefreshToken(response.session.refreshToken)
        
        try await supabaseClient.auth.setSession(
            accessToken: response.session.accessToken,
            refreshToken: response.session.refreshToken
        )
        
        self.currentUser = response.user
        self.isAuthenticated = true
        self.authState = .authenticated(response.user)
        
        return response.user
    }
    
    func signInWithApple(_ request: AppleSignInRequest) async throws -> User {
        errorMessage = nil
        
        var body = try request.asDictionary()
        if let fullName = request.fullName {
            body["full_name"] = [
                "givenName": fullName.givenName ?? "",
                "familyName": fullName.familyName ?? ""
            ]
        }
        
        let response: AuthResponse = try await apiClient.request(
            .post("/auth/apple", body: body),
            responseType: AuthResponse.self
        )
        
        keychain.setAccessToken(response.session.accessToken)
        keychain.setRefreshToken(response.session.refreshToken)
        
        if let appleUserID = request.fullName?.givenName {
            keychain.setAppleUserID(appleUserID)
        }
        
        try await supabaseClient.auth.setSession(
            accessToken: response.session.accessToken,
            refreshToken: response.session.refreshToken
        )
        
        self.currentUser = response.user
        self.isAuthenticated = true
        self.authState = .authenticated(response.user)
        
        return response.user
    }
    
    func refreshAccessToken() async throws -> String {
        let response: [String: String] = try await apiClient.request(
            .post("/auth/refresh", body: [
                "refresh_token": keychain.getRefreshToken() ?? ""
            ]),
            responseType: [String: String].self
        )
        
        let newToken = response["access_token"] ?? ""
        keychain.setAccessToken(newToken)
        return newToken
    }
    
    func signOut() async {
        // Call backend logout
        if let refreshToken = keychain.getRefreshToken() {
            try? await apiClient.requestVoid(
                .post("/auth/logout", body: ["refresh_token": refreshToken])
            )
        }
        
        // Clear local state
        keychain.clearTokens()
        try? await supabaseClient.auth.signOut()
        
        self.currentUser = nil
        self.isAuthenticated = false
        self.authState = .unauthenticated
    }
    
    func requestPasswordReset(_ email: String) async throws {
        try await apiClient.requestVoid(
            .post("/auth/password/reset/request", body: ["email": email])
        )
    }
    
    func confirmPasswordReset(_ request: PasswordResetConfirm) async throws {
        try await apiClient.requestVoid(
            .post("/auth/password/reset/confirm", body: try request.asDictionary())
        )
    }
    
    func verifyEmail(_ token: String) async throws {
        try await apiClient.requestVoid(
            .post("/auth/email/verify", body: ["token": token])
        )
    }
    
    func verifyPhone(_ phone: String, _ code: String) async throws {
        try await apiClient.requestVoid(
            .post("/auth/phone/verify", body: ["phone": phone, "code": code])
        )
    }
    
    func updateProfile(_ request: ProfileUpdateRequest) async throws -> User {
        let user = try await apiClient.request(
            .patch("/users/me", body: try request.asDictionary()),
            responseType: User.self
        )
        
        self.currentUser = user
        self.authState = .authenticated(user)
        
        return user
    }
    
    func deleteAccount() async throws {
        try await apiClient.requestVoid(.delete("/users/me"))
        await signOut()
    }
}

// MARK: - Codable Helpers

extension Encodable {
    func asDictionary() throws -> [String: Any] {
        let data = try JSONEncoder.apiEncoder.encode(self)
        guard let dict = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw EncodingError.invalidValue(self, .init(codingPath: [], debugDescription: "Not a dictionary"))
        }
        return dict
    }
}