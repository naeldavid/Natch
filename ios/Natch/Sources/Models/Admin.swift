import Foundation

// MARK: - Admin overview

/// Response of `GET /admin/overview`: real platform counters and financial
/// totals computed server-side with the service role.
struct AdminOverview: Decodable, Equatable, Sendable {
    struct Users: Decodable, Equatable, Sendable {
        let customers: Int
        let providers: Int
        let verifiedProviders: Int
        let pendingVerifications: Int
    }

    struct Catalog: Decodable, Equatable, Sendable {
        let services: Int
        let pendingReview: Int
    }

    struct Bookings: Decodable, Equatable, Sendable {
        let total: Int
        let completed: Int
        let cancelled: Int
        let disputed: Int
    }

    struct Financial: Decodable, Equatable, Sendable {
        let transactionVolumeXof: Int
        let commissionRevenueXof: Int
        let providerProceedsXof: Int
        let pendingPayoutsXof: Int
        let pendingPayoutsCount: Int
    }

    struct Disputes: Decodable, Equatable, Sendable {
        let open: Int
    }

    let users: Users
    let catalog: Catalog
    let bookings: Bookings
    let financial: Financial
    let disputes: Disputes
}

// MARK: - Admin users

/// Row returned by `GET /admin/users`.
struct AdminUserRow: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let email: String
    let role: String
    let isActive: Bool
    let suspendedAt: Date?
    let suspendedReason: String?
    let deletedAt: Date?
    let createdAt: Date
    let lastLoginAt: Date?
    let firstName: String?
    let lastName: String?
    let avatarUrl: String?

    var displayName: String {
        let full = [firstName, lastName].compactMap { $0 }.joined(separator: " ")
        return full.isEmpty ? email : full
    }

    var initials: String {
        let first = firstName?.prefix(1) ?? email.prefix(1)
        let last = lastName?.prefix(1) ?? ""
        return "\(first)\(last)".uppercased()
    }

    var roleDisplayName: String {
        switch role {
        case "customer": return "Client"
        case "provider": return "Prestataire"
        case "admin": return "Admin"
        default: return role.capitalized
        }
    }

    var isAdmin: Bool { role == "admin" }
    var isDeleted: Bool { deletedAt != nil }
}

// MARK: - Service moderation

/// Moderation state of a service (`services.moderation_status`).
enum AdminModerationStatus: String, Decodable, Equatable, Sendable, CaseIterable {
    case draft
    case pendingReview = "pending_review"
    case approved
    case rejected
    case suspended

    var displayName: String {
        switch self {
        case .draft: return "Brouillon"
        case .pendingReview: return "En revue"
        case .approved: return "Approuvé"
        case .rejected: return "Refusé"
        case .suspended: return "Suspendu"
        }
    }
}

/// Decision sent to `POST /admin/services/:id/moderate`.
enum AdminModerationDecision: String, Sendable {
    case approved
    case rejected
    case suspended
}

/// Row returned by `GET /admin/services`.
struct AdminModerationService: Decodable, Equatable, Identifiable, Sendable {
    struct Provider: Decodable, Equatable, Sendable {
        let id: String
        let businessName: String
        let verificationStatus: VerificationStatus
    }

    struct Category: Decodable, Equatable, Sendable {
        let id: String
        let nameFr: String
    }

    let id: String
    let titleFr: String
    let descriptionFr: String
    let basePriceXof: Int
    let moderationStatus: AdminModerationStatus
    let moderationNote: String?
    let submittedAt: Date?
    let createdAt: Date
    let provider: Provider?
    let category: Category?
}

// MARK: - Provider verification

/// Row returned by `GET /admin/providers`.
struct AdminProviderRow: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let businessName: String
    let city: String?
    let verificationStatus: VerificationStatus
    let rejectionReason: String?
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let isAvailable: Bool
    let submittedAt: Date?
    let createdAt: Date
    let email: String?
    let firstName: String?
    let lastName: String?

    var contactName: String {
        let full = [firstName, lastName].compactMap { $0 }.joined(separator: " ")
        return full.isEmpty ? (email ?? "") : full
    }
}

/// Decision sent to `POST /admin/providers/:id/verification`.
enum AdminVerificationDecision: String, Sendable {
    case approve
    case reject
    case suspend
}

// MARK: - Bookings oversight

/// Row returned by `GET /admin/bookings`.
struct AdminBookingRow: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingNumber: String
    let status: BookingStatus
    let scheduledStartAt: Date
    let totalAmountXof: Int
    let createdAt: Date
    let customerEmail: String?
    let customerName: String?
    let providerBusinessName: String?

    var customerDisplay: String {
        if let customerName, !customerName.isEmpty { return customerName }
        return customerEmail ?? "—"
    }
}
