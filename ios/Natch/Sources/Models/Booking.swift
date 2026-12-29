import Foundation

// MARK: - Booking status

/// The backend booking lifecycle. Mirrors `bookings.status`.
///
/// pending → accepted → confirmed → in_progress → completed
/// plus: rejected, cancelled, refunded, disputed.
enum BookingStatus: String, Decodable, Equatable, Sendable, CaseIterable {
    case pending
    case accepted
    case rejected
    case confirmed
    case inProgress = "in_progress"
    case completed
    case cancelled
    case refunded
    case disputed

    var displayName: String {
        switch self {
        case .pending: return "En attente"
        case .accepted: return "Acceptée"
        case .rejected: return "Refusée"
        case .confirmed: return "Confirmée"
        case .inProgress: return "En cours"
        case .completed: return "Terminée"
        case .cancelled: return "Annulée"
        case .refunded: return "Remboursée"
        case .disputed: return "Litige"
        }
    }

    /// Awaiting action from the provider.
    var isAwaitingProvider: Bool { self == .pending }
    /// Awaiting payment from the customer.
    var isAwaitingPayment: Bool { self == .accepted }
    /// Paid and scheduled.
    var isConfirmed: Bool { self == .confirmed }
    /// Service being performed.
    var isInProgress: Bool { self == .inProgress }
    /// Finished.
    var isCompleted: Bool { self == .completed }
    /// Terminal states.
    var isFinal: Bool {
        switch self {
        case .completed, .cancelled, .refunded, .rejected: return true
        default: return false
        }
    }
    /// Customer may cancel.
    var canCancel: Bool {
        switch self {
        case .pending, .accepted, .confirmed: return true
        default: return false
        }
    }
    /// Customer may review.
    var canReview: Bool { self == .completed }
}

// MARK: - Booking list item

struct BookingListServiceSummary: Decodable, Equatable, Sendable {
    let id: String
    let titleFr: String
    let basePriceXof: Int
    let pricingModel: PricingModel
}

struct BookingListCustomer: Decodable, Equatable, Sendable {
    let firstName: String?
    let lastName: String?
    let avatarUrl: String?

    var displayName: String {
        [firstName, lastName].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
    }
}

struct BookingListProvider: Decodable, Equatable, Sendable {
    let id: String
    let businessName: String
    let avatarUrl: String?
}

/// A booking as returned by `GET /bookings` (list).
struct BookingListItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingNumber: String
    let status: BookingStatus
    let scheduledStartAt: Date
    let scheduledEndAt: Date
    let totalAmountXof: Int
    let createdAt: Date
    let paymentExpiresAt: Date?
    let service: BookingListServiceSummary?
    let customer: BookingListCustomer?
    let provider: BookingListProvider?
}

/// `GET /bookings` → `{ data: [BookingListItem], meta }`.
typealias BookingPage = Page<BookingListItem>

// MARK: - Booking detail

struct BookingPricing: Decodable, Equatable, Sendable {
    let basePriceXof: Int
    let packagesPriceXof: Int
    let addOnsPriceXof: Int
    let travelFeeXof: Int
    let totalAmountXof: Int
}

struct BookingServiceSummary: Decodable, Equatable, Sendable {
    let id: String
    let titleFr: String
    let descriptionFr: String
    let basePriceXof: Int
    let pricingModel: PricingModel
    let estimatedDurationMinutes: Int?
}

struct BookingProviderSummary: Decodable, Equatable, Sendable {
    let id: String
    let businessName: String
    let description: String?
    let city: String?
    let avatarUrl: String?
    let verificationStatus: VerificationStatus
    let averageRating: Double
    let totalReviews: Int

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

/// A selected package/add-on snapshot on a booking (raw row).
struct SelectedOption: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let optionType: String
    let nameFrSnapshot: String
    let priceXofSnapshot: Int
}

/// An entry in the booking status history (raw row).
struct BookingStatusHistoryEntry: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let fromStatus: String?
    let toStatus: String
    let changedByRole: String?
    let reason: String?
    let createdAt: Date
}

/// The payment attached to a booking detail (camelCase, mapped server-side).
struct BookingPayment: Decodable, Equatable, Sendable {
    let id: String
    let status: PaymentStatus
    let amountXof: Int
    let paymentUrl: String?
    let expiresAt: Date?
    let paidAt: Date?
    let commissionAmountXof: Int
    let providerAmountXof: Int
    let refundedAmountXof: Int
}

/// The address snapshot captured at booking creation. Encodable (not
/// auto-synthesized) because the app builds a body when creating a booking.
struct AddressSnapshot: Codable, Equatable, Sendable {
    let addressLine1: String?
    let addressLine2: String?
    let city: String?
    let region: String?
    let recipientName: String?
    let phone: String?
    let latitude: Double?
    let longitude: Double?

    var displayLine: String {
        [addressLine1, addressLine2, city, region].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

/// A full booking (`GET /bookings/:id` and all transitions).
struct Booking: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingNumber: String
    let status: BookingStatus
    let scheduledStartAt: Date
    let scheduledEndAt: Date
    let actualStartAt: Date?
    let actualEndAt: Date?
    let addressSnapshot: AddressSnapshot?
    let customerNotes: String?
    let providerNotes: String?
    let cancellationReason: String?
    let rejectionReason: String?
    let pricing: BookingPricing
    let paymentExpiresAt: Date?
    let createdAt: Date
    let confirmedAt: Date?
    let completedAt: Date?
    let service: BookingServiceSummary?
    let provider: BookingProviderSummary?
    let selectedOptions: [SelectedOption]
    let payment: BookingPayment?
    let statusHistory: [BookingStatusHistoryEntry]
    let viewerRole: String

    var isCustomer: Bool { viewerRole == "customer" }
    var isProviderViewer: Bool { viewerRole == "provider" }
}

/// Envelope for booking detail/mutation responses (`{ data: { booking } }`).
struct BookingResponse: Decodable, Sendable {
    let booking: Booking
}

// MARK: - Booking creation

/// Body for `POST /bookings`.
struct CreateBookingInput: Encodable, Sendable {
    let serviceId: String
    let scheduledStart: String
    let packageIds: [String]?
    let addOnIds: [String]?
    let address: AddressSnapshot?
    let customerNotes: String?
}

struct CancelBookingInput: Encodable, Sendable {
    let reason: String?
}

struct RejectBookingInput: Encodable, Sendable {
    let reason: String?
}

struct OpenDisputeInput: Encodable, Sendable {
    let reason: String
    let description: String?
}

/// Result of `POST /bookings/:id/dispute`.
struct DisputeResult: Decodable, Equatable, Sendable {
    let disputeId: String
}

// MARK: - Booking list query

struct BookingListQuery: Encodable, Sendable {
    enum Role: String, Encodable, Sendable {
        case customer
        case provider
    }

    var role: Role
    var status: String?
    var cursor: String?
    var limit: Int?
}