import Foundation

// MARK: - User & Auth

/// The authenticated user. Mirrors the backend `UserDto`
/// (`GET /auth/me`, `GET /users/me`). `isProvider` is derived server-side
/// from the existence of a provider profile — the app never infers provider
/// status locally, so a user cannot gain provider UI by flipping local state.
struct User: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let email: String
    let role: UserRole
    let emailVerified: Bool
    let phoneVerified: Bool
    let firstName: String?
    let lastName: String?
    let avatarUrl: String?
    let phone: String?
    let isProvider: Bool

    enum UserRole: String, Decodable, Equatable, Sendable {
        case customer
        case provider
        case admin
    }

    var fullName: String {
        [firstName, lastName].compactMap { $0 }.joined(separator: " ")
    }

    var displayName: String {
        let full = fullName
        return full.isEmpty ? email : full
    }

    var initials: String {
        let first = firstName?.prefix(1) ?? email.prefix(1)
        let last = lastName?.prefix(1) ?? ""
        return "\(first)\(last)".uppercased()
    }

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

/// A Supabase session as returned by the backend `/auth/*` endpoints.
struct Session: Decodable, Equatable, Sendable {
    let accessToken: String
    let refreshToken: String
    let expiresIn: Int?
}

/// Payload of `POST /auth/register|login|apple` and `POST /auth/refresh`.
struct AuthResult: Decodable, Sendable {
    let session: Session
    let user: User
}

/// Payload of `GET /auth/me` and `GET /users/me` (`{ data: { user } }`).
struct UserResponse: Decodable, Sendable {
    let user: User
}

// MARK: - Addresses

/// A saved booking address. Mirrors the raw `booking_addresses` row
/// (snake_case → camelCase via the shared decoder).
struct Address: Decodable, Equatable, Identifiable, Sendable {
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

    var displayTitle: String {
        label ?? recipientName ?? "Adresse"
    }

    var fullAddress: String {
        [addressLine1, addressLine2, city, region].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

/// Request body for creating/updating an address (camelCase, matches backend Zod schema).
struct AddressInput: Encodable, Sendable {
    var label: String?
    var recipientName: String?
    var phone: String?
    var addressLine1: String
    var addressLine2: String?
    var city: String
    var region: String?
    var postalCode: String?
    var latitude: Double?
    var longitude: Double?
    var isDefault: Bool?

    init(
        label: String? = nil,
        recipientName: String? = nil,
        phone: String? = nil,
        addressLine1: String,
        addressLine2: String? = nil,
        city: String,
        region: String? = nil,
        postalCode: String? = nil,
        latitude: Double? = nil,
        longitude: Double? = nil,
        isDefault: Bool? = nil
    ) {
        self.label = label
        self.recipientName = recipientName
        self.phone = phone
        self.addressLine1 = addressLine1
        self.addressLine2 = addressLine2
        self.city = city
        self.region = region
        self.postalCode = postalCode
        self.latitude = latitude
        self.longitude = longitude
        self.isDefault = isDefault
    }

    init(address: Address) {
        label = address.label
        recipientName = address.recipientName
        phone = address.phone
        addressLine1 = address.addressLine1
        addressLine2 = address.addressLine2
        city = address.city
        region = address.region
        postalCode = address.postalCode
        latitude = address.latitude
        longitude = address.longitude
        isDefault = address.isDefault
    }
}

// MARK: - Profile update

/// Request body for `PATCH /users/me`.
struct UpdateProfileInput: Encodable, Sendable {
    var firstName: String?
    var lastName: String?
    var phone: String?
    var avatarUrl: String?
    var dateOfBirth: String?
    var gender: String?
    var notificationPreferences: NotificationPreferences?
}

/// Notification preferences stored as JSONB on the user profile.
struct NotificationPreferences: Codable, Equatable, Sendable {
    var bookingUpdates: Bool
    var messages: Bool
    var promotions: Bool
    var payouts: Bool

    init(
        bookingUpdates: Bool = true,
        messages: Bool = true,
        promotions: Bool = false,
        payouts: Bool = true
    ) {
        self.bookingUpdates = bookingUpdates
        self.messages = messages
        self.promotions = promotions
        self.payouts = payouts
    }
}

// MARK: - Favorites & recently viewed

struct Favorite: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let targetType: String
    let targetId: String
}

struct RecentlyViewed: Decodable, Equatable, Identifiable, Sendable {
    let serviceId: String
    let viewedAt: Date?
    var id: String { serviceId }
}

// MARK: - Requests

struct RegisterInput: Encodable, Sendable {
    let email: String
    let password: String
    let firstName: String
    let lastName: String
    let phone: String?
}

struct LoginInput: Encodable, Sendable {
    let email: String
    let password: String
}

struct AppleSignInInput: Encodable, Sendable {
    let identityToken: String
    let authorizationCode: String?
    let fullName: FullName?

    struct FullName: Encodable, Sendable {
        let givenName: String?
        let familyName: String?
    }
}

struct RefreshInput: Encodable, Sendable {
    let refreshToken: String
}

struct PasswordResetRequestInput: Encodable, Sendable {
    let email: String
}

struct PasswordUpdateInput: Encodable, Sendable {
    let newPassword: String
}