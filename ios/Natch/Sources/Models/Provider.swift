import Foundation

// MARK: - Verification

/// Provider verification lifecycle. Mirrors the backend `verification_status`.
enum VerificationStatus: String, Decodable, Equatable, Sendable {
    case unverified
    case pendingVerification = "pending_verification"
    case verified
    case suspended

    var displayName: String {
        switch self {
        case .unverified: return "Non vérifié"
        case .pendingVerification: return "En cours de vérification"
        case .verified: return "Vérifié"
        case .suspended: return "Suspendu"
        }
    }

    var isVerified: Bool { self == .verified }
}

enum VerificationDocumentType: String, Decodable, Equatable, Sendable {
    case nationalId = "national_id"
    case passport
    case businessPermit = "business_permit"
    case certificate
    case other

    var displayName: String {
        switch self {
        case .nationalId: return "Carte nationale d'identité"
        case .passport: return "Passeport"
        case .businessPermit: return "Permis / registre entreprise"
        case .certificate: return "Certificat"
        case .other: return "Autre"
        }
    }
}

enum VerificationDocumentStatus: String, Decodable, Equatable, Sendable {
    case pending
    case approved
    case rejected
}

/// A submitted verification document (raw row, camelCased by the decoder).
struct VerificationDocument: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let documentType: VerificationDocumentType
    let filePath: String
    let fileName: String
    let mimeType: String
    let fileSizeBytes: Int
    let status: VerificationDocumentStatus
    let reviewNote: String?
    let createdAt: Date
}

/// An entry in the verification decision history.
struct VerificationHistoryEntry: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let fromStatus: String?
    let toStatus: String
    let reason: String?
    let createdAt: Date
}

// MARK: - Payment account

enum PayoutMethod: String, Decodable, Equatable, Sendable {
    case orangeMoney = "orange_money"
    case wave
    case moovMoney = "moov_money"
    case bank

    var displayName: String {
        switch self {
        case .orangeMoney: return "Orange Money"
        case .wave: return "Wave"
        case .moovMoney: return "Moov Money"
        case .bank: return "Virement bancaire"
        }
    }
}

enum PaymentAccountStatus: String, Decodable, Equatable, Sendable {
    case notStarted = "not_started"
    case pending
    case ready
    case rejected
    case suspended

    var displayName: String {
        switch self {
        case .notStarted: return "Non configuré"
        case .pending: return "En attente de validation"
        case .ready: return "Actif"
        case .rejected: return "Rejeté"
        case .suspended: return "Suspendu"
        }
    }
}

/// A provider's payout account. Fields are optional because the embedded
/// variant (in the provider profile) and the standalone variant carry
/// different subsets.
struct ProviderPaymentAccount: Decodable, Equatable, Sendable {
    let id: String?
    let providerId: String?
    let paymentProvider: String?
    let externalAccountId: String?
    let accountStatus: PaymentAccountStatus?
    let payoutMethod: PayoutMethod?
    let payoutDestinationMasked: String?

    var isReady: Bool { accountStatus == .ready }
}

/// Request body for `POST /providers/me/payment-account`.
struct PaymentAccountInput: Encodable, Sendable {
    let payoutMethod: PayoutMethodInput
    let payoutDestination: String
}

/// Encodable mirror of `PayoutMethod` (request bodies use the same raw values).
enum PayoutMethodInput: String, Encodable, Sendable {
    case orangeMoney = "orange_money"
    case wave
    case moovMoney = "moov_money"
    case bank
}

extension PayoutMethod {
    var input: PayoutMethodInput {
        switch self {
        case .orangeMoney: return .orangeMoney
        case .wave: return .wave
        case .moovMoney: return .moovMoney
        case .bank: return .bank
        }
    }
}

// MARK: - My provider profile

/// The provider's own profile (`GET /providers/me`), a raw `provider_profiles`
/// row plus the embedded payment account.
struct ProviderProfile: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let userId: String
    let businessName: String
    let description: String?
    let phone: String?
    let city: String?
    let address: String?
    let avatarUrl: String?
    let yearsExperience: Int?
    let coverageAreas: [String]?
    let isAvailable: Bool
    let slotDurationMinutes: Int
    let maxConcurrentBookings: Int
    let verificationStatus: VerificationStatus
    let verificationSubmittedAt: Date?
    let verificationReviewedAt: Date?
    let rejectionReason: String?
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let createdAt: Date
    let paymentAccount: ProviderPaymentAccount?

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

/// `GET /providers/me`, `PATCH /providers/me`, `POST /providers`,
/// `POST /providers/me/verification/submit` → `{ data: { profile } }`.
struct ProviderProfileResponse: Decodable, Sendable {
    let profile: ProviderProfile
}

/// Request body for `POST /providers` (become a provider).
struct BecomeProviderInput: Encodable, Sendable {
    let businessName: String
    let description: String?
    let phone: String?
    let city: String?
    let address: String?
    let yearsExperience: Int?
    let coverageAreas: [String]?
}

/// Request body for `PATCH /providers/me`.
struct UpdateProviderProfileInput: Encodable, Sendable {
    var businessName: String?
    var description: String?
    var phone: String?
    var city: String?
    var address: String?
    var avatarUrl: String?
    var yearsExperience: Int?
    var coverageAreas: [String]?
    var isAvailable: Bool?
    var slotDurationMinutes: Int?
    var maxConcurrentBookings: Int?
}

// MARK: - Public provider profile

/// The public marketplace view of a provider (`GET /providers/:id/public`).
struct ProviderPublicProfile: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let businessName: String
    let description: String?
    let city: String?
    let avatarUrl: String?
    let verificationStatus: VerificationStatus
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let isAvailable: Bool
    let memberSince: Date
    let approvedServicesCount: Int

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

/// `GET /providers/:id/public` → `{ data: { provider } }`.
struct ProviderPublicResponse: Decodable, Sendable {
    let provider: ProviderPublicProfile
}

// MARK: - Availability

/// A weekly working window (raw row). `dayOfWeek`: 0 = Monday … 6 = Sunday.
struct WeeklyAvailability: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let dayOfWeek: Int
    let startTime: String
    let endTime: String
    let isActive: Bool

    static let dayNamesFr = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]

    var dayName: String {
        WeeklyAvailability.dayNamesFr.indices.contains(dayOfWeek) ? WeeklyAvailability.dayNamesFr[dayOfWeek] : "—"
    }

    var timeRange: String { "\(startTime) – \(endTime)" }
}

struct WeeklyAvailabilityInput: Encodable, Sendable {
    let dayOfWeek: Int
    let startTime: String
    let endTime: String
}

struct WeeklyAvailabilityResponse: Decodable, Sendable {
    let slots: [WeeklyAvailability]
}

struct WeeklyAvailabilityMutationResponse: Decodable, Sendable {
    let slot: WeeklyAvailability
}

/// A date-range unavailability (raw row). Dates are `yyyy-MM-dd` strings.
struct UnavailableDate: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let startDate: String
    let endDate: String
    let reason: String?
}

struct UnavailableDateInput: Encodable, Sendable {
    let startDate: String
    let endDate: String
    let reason: String?
}

struct UnavailableDateListResponse: Decodable, Sendable {
    let dates: [UnavailableDate]
}

// MARK: - Dashboard

struct ProviderBalance: Decodable, Equatable, Sendable {
    let totalEarningsXof: Int
    let paidOutXof: Int
    let pendingPayoutXof: Int
    let availableXof: Int
}

struct ProviderDashboardCounters: Decodable, Equatable, Sendable {
    let pendingRequests: Int
    let activeBookings: Int
    let completedBookings: Int
}

struct ProviderDashboardProfile: Decodable, Equatable, Sendable {
    let id: String
    let businessName: String
    let verificationStatus: VerificationStatus
    let rejectionReason: String?
    let averageRating: Double
    let totalReviews: Int
    let isAvailable: Bool
}

/// A booking row as embedded in the provider dashboard (customer info ignored
/// for robustness — the dashboard shows number/time/amount/status).
struct DashboardBooking: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingNumber: String
    let scheduledStartAt: Date
    let scheduledEndAt: Date?
    let status: BookingStatus
    let totalAmountXof: Int
    let createdAt: Date?
}

struct DashboardReview: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let rating: Int
    let titleFr: String?
    let commentFr: String?
    let createdAt: Date
}

/// `GET /providers/me/dashboard` → `{ data: <ProviderDashboard> }`.
struct ProviderDashboard: Decodable, Equatable, Sendable {
    let profile: ProviderDashboardProfile
    let paymentAccount: ProviderPaymentAccount?
    let counters: ProviderDashboardCounters
    let pendingRequests: [DashboardBooking]
    let todayBookings: [DashboardBooking]
    let upcomingBookings: [DashboardBooking]
    let balance: ProviderBalance
    let recentReviews: [DashboardReview]
}

// MARK: - Earnings

struct ProviderEarningsTotals: Decodable, Equatable, Sendable {
    let grossXof: Int
    let commissionXof: Int
    let netXof: Int
    let refundedXof: Int
}

/// `GET /payouts/earnings` → `{ data: <ProviderEarnings> }`.
struct ProviderEarnings: Decodable, Equatable, Sendable {
    let balance: ProviderBalance
    let totals: ProviderEarningsTotals
    let paymentCount: Int
}

// MARK: - Payouts

enum PayoutStatus: String, Decodable, Equatable, Sendable {
    case pending
    case processing
    case paid
    case failed
    case cancelled

    var displayName: String {
        switch self {
        case .pending: return "En attente"
        case .processing: return "En traitement"
        case .paid: return "Payé"
        case .failed: return "Échoué"
        case .cancelled: return "Annulé"
        }
    }
}

/// A provider payout (raw row).
struct Payout: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let amountXof: Int
    let status: PayoutStatus
    let paymentProvider: String
    let providerReference: String?
    let failureReason: String?
    let requestedAt: Date
    let initiatedAt: Date?
    let settledAt: Date?
}

struct PayoutPage: Decodable, Sendable {
    let data: [Payout]
    let meta: PageMeta?
}

struct RequestPayoutInput: Encodable, Sendable {
    let amountXof: Int
}

/// Result of `POST /payouts` (`{ data: result }`).
struct PayoutRequestResult: Decodable, Equatable, Sendable {
    let payoutId: String
    let status: PayoutStatus
    let amountXof: Int
    let manualProcessingRequired: Bool
    let message: String
}

// MARK: - Verification document submission

struct VerificationDocumentInput: Encodable, Sendable {
    let documentType: VerificationDocumentTypeInput
    let filePath: String
    let fileName: String
    let mimeType: String
    let fileSizeBytes: Int
}

/// Encodable mirror of `VerificationDocumentType`.
enum VerificationDocumentTypeInput: String, Encodable, Sendable {
    case nationalId = "national_id"
    case passport
    case businessPermit = "business_permit"
    case certificate
    case other
}

struct VerificationDocumentListResponse: Decodable, Sendable {
    let documents: [VerificationDocument]
}

struct VerificationHistoryResponse: Decodable, Sendable {
    let history: [VerificationHistoryEntry]
}

struct PaymentAccountResponse: Decodable, Sendable {
    let account: ProviderPaymentAccount?
}