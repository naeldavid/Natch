import Foundation

/// User model matching backend API
struct User: Codable, Identifiable, Equatable {
    let id: String
    let email: String
    let role: UserRole
    let emailVerified: Bool
    let phone: String?
    let phoneVerified: Bool
    let lastLoginAt: Date?
    let createdAt: Date
    let profile: UserProfile?
    
    enum UserRole: String, Codable, CaseIterable {
        case customer = "customer"
        case provider = "provider"
        case admin = "admin"
        
        var displayName: String {
            switch self {
            case .customer: return "Client"
            case .provider: return "Prestataire"
            case .admin: return "Administrateur"
            }
        }
    }
}

struct UserProfile: Codable, Equatable {
    let userId: String
    let firstName: String
    let lastName: String
    let avatarUrl: String?
    let dateOfBirth: Date?
    let gender: String?
    let preferredLanguage: String
    let timezone: String
    let notificationPreferences: NotificationPreferences
    
    var fullName: String {
        "\(firstName) \(lastName)"
    }
    
    var avatarURL: URL? {
        guard let urlString = avatarUrl else { return nil }
        return URL(string: urlString)
    }
}

struct NotificationPreferences: Codable, Equatable {
    var push: Bool = true
    var email: Bool = true
    var sms: Bool = false
    var bookingUpdates: Bool = true
    var messages: Bool = true
    var promotions: Bool = false
    var payouts: Bool = true
}

/// Auth response from backend
struct AuthResponse: Codable {
    let user: User
    let session: Session
}

struct Session: Codable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int
}

/// Registration request
struct RegisterRequest: Codable {
    let email: String
    let password: String
    let firstName: String
    let lastName: String
    let phone: String?
    let role: User.UserRole
}

/// Login request
struct LoginRequest: Codable {
    let email: String
    let password: String
}

/// Apple Sign In request
struct AppleSignInRequest: Codable {
    let identityToken: String
    let authorizationCode: String?
    let fullName: PersonNameComponents?
}

/// Password reset requests
struct PasswordResetRequest: Codable {
    let email: String
}

struct PasswordResetConfirm: Codable {
    let token: String
    let password: String
}

/// Email verification
struct EmailVerifyRequest: Codable {
    let token: String
}

/// Phone verification
struct PhoneVerifyRequest: Codable {
    let phone: String
    let code: String
}

/// Profile update request
struct ProfileUpdateRequest: Codable {
    let firstName: String?
    let lastName: String?
    let avatarUrl: String?
    let dateOfBirth: Date?
    let gender: String?
    let notificationPreferences: NotificationPreferences?
}

/// Address model
struct Address: Codable, Identifiable, Equatable {
    let id: String
    let label: String?
    let recipientName: String?
    let phone: String?
    let addressLine1: String
    let addressLine2: String?
    let city: String
    let region: String?
    let postalCode: String?
    let country: String
    let latitude: Double?
    let longitude: Double?
    let isDefault: Bool
    
    var formattedAddress: String {
        var components = [addressLine1]
        if let line2 = addressLine2 { components.append(line2) }
        components.append(city)
        if let region = region { components.append(region) }
        if let postalCode = postalCode { components.append(postalCode) }
        components.append(country)
        return components.joined(separator: ", ")
    }
    
    var shortAddress: String {
        [addressLine1, city].compactMap { $0 }.joined(separator: ", ")
    }
}

struct CreateAddressRequest: Codable {
    let label: String?
    let recipientName: String?
    let phone: String?
    let addressLine1: String
    let addressLine2: String?
    let city: String
    let region: String?
    let postalCode: String?
    let country: String
    let latitude: Double?
    let longitude: Double?
    let isDefault: Bool?
}