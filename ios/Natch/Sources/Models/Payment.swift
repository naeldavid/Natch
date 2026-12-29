import Foundation

// MARK: - Payment status

/// Mirrors the backend `payments.status`.
enum PaymentStatus: String, Decodable, Equatable, Sendable {
    case created
    case pending
    case succeeded
    case failed
    case cancelled
    case refunded
    case partiallyRefunded = "partially_refunded"

    var displayName: String {
        switch self {
        case .created: return "Créé"
        case .pending: return "En attente"
        case .succeeded: return "Réussi"
        case .failed: return "Échoué"
        case .cancelled: return "Annulé"
        case .refunded: return "Remboursé"
        case .partiallyRefunded: return "Partiellement remboursé"
        }
    }

    var isTerminal: Bool {
        switch self {
        case .succeeded, .failed, .cancelled, .refunded: return true
        default: return false
        }
    }
}

enum PaymentMethodKind: String, Encodable, Sendable {
    case orangeMoney = "orange_money"
    case wave
    case moovMoney = "moov_money"
    case card
    case bankTransfer = "bank_transfer"
}

// MARK: - Payment intent

/// Result of `POST /payments/intent` (`{ data: result }`).
///
/// IMPORTANT: when payments are disabled platform-wide the backend returns
/// 503 `FEATURE_DISABLED`; when the commission is unset it returns 503
/// `COMMISSION_NOT_CONFIGURED`. The UI surfaces those as "unavailable"
/// states — it never simulates a successful payment.
struct PaymentIntentResult: Decodable, Equatable, Sendable {
    let paymentId: String
    let status: PaymentStatus
    let amountXof: Int
    let checkoutUrl: String?
    let expiresAt: Date?
    let provider: String
}

/// `GET /payments/:id` → `{ data: { payment } }`.
struct PaymentDetail: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingId: String
    let bookingNumber: String
    let status: PaymentStatus
    let amountXof: Int
    let commissionAmountXof: Int
    let providerAmountXof: Int
    let refundedAmountXof: Int
    let paymentUrl: String?
    let expiresAt: Date?
    let paidAt: Date?
    let failureReason: String?
    let provider: String
    let createdAt: Date
}

struct PaymentResponse: Decodable, Sendable {
    let payment: PaymentDetail
}

/// Result of `POST /payments/:id/sync`.
struct PaymentSyncResult: Decodable, Equatable, Sendable {
    let status: PaymentStatus
    let applied: Bool
}

// MARK: - Refunds

enum RefundReason: String, Encodable, Sendable {
    case customerRequest = "customer_request"
    case providerCancelled = "provider_cancelled"
    case adminAction = "admin_action"
    case disputeResolution = "dispute_resolution"
    case paymentFailure = "payment_failure"
}

/// Body for `POST /refunds`.
struct RefundInput: Encodable, Sendable {
    let paymentId: String
    let amountXof: Int?
    let reason: RefundReason
}

/// Result of `POST /refunds` (`{ data: result }`).
struct RefundResult: Decodable, Equatable, Sendable {
    let refundId: String
    let status: RefundStatus
    let amountXof: Int
    let manualProcessingRequired: Bool
    let message: String
}

enum RefundStatus: String, Decodable, Equatable, Sendable {
    case pending
    case processing
    case succeeded
    case failed

    var displayName: String {
        switch self {
        case .pending: return "En attente"
        case .processing: return "En traitement"
        case .succeeded: return "Effectué"
        case .failed: return "Échoué"
        }
    }
}

// MARK: - Public platform config

/// `GET /platform/config` → `{ data: { config } }`. Public, non-secret flags
/// the app uses to gate payment UI honestly.
struct PublicConfig: Decodable, Equatable, Sendable {
    let paymentsEnabled: Bool?
    let paymentProvider: String?
    let platformCurrency: String?
    let platformTimezone: String?
    let cancellationWindowHours: Int?
    let maxBookingAdvanceDays: Int?

    init(from decoder: Decoder) throws {
        // The backend returns `config` as a dictionary of key → raw value.
        // `convertFromSnakeCase` may or may not rewrite dynamic dictionary
        // keys, so each field is looked up under both snake_case and
        // camelCase spellings. The app never *depends* on this endpoint:
        // payment attempts handle 503 FEATURE_DISABLED / COMMISSION_NOT_CONFIGURED
        // gracefully regardless.
        let container = try decoder.singleValueContainer()
        let raw = try container.decode([String: JSONValue].self)

        func first(_ keys: [String]) -> JSONValue? {
            for key in keys {
                if let value = raw[key] { return value }
            }
            return nil
        }
        func bool(_ keys: [String]) -> Bool? {
            if case let .bool(value)? = first(keys) { return value }
            return nil
        }
        func int(_ keys: [String]) -> Int? {
            if case let .number(value)? = first(keys) { return Int(value) }
            return nil
        }
        func string(_ keys: [String]) -> String? {
            first(keys)?.stringValue
        }

        paymentsEnabled = bool(["payments_enabled", "paymentsEnabled"])
        paymentProvider = string(["payment_provider", "paymentProvider"])
        platformCurrency = string(["platform_currency", "platformCurrency"])
        platformTimezone = string(["platform_timezone", "platformTimezone"])
        cancellationWindowHours = int(["cancellation_window_hours", "cancellationWindowHours"])
        maxBookingAdvanceDays = int(["max_booking_advance_days", "maxBookingAdvanceDays"])
    }

    init(
        paymentsEnabled: Bool?,
        paymentProvider: String?,
        platformCurrency: String?,
        platformTimezone: String?,
        cancellationWindowHours: Int?,
        maxBookingAdvanceDays: Int?
    ) {
        self.paymentsEnabled = paymentsEnabled
        self.paymentProvider = paymentProvider
        self.platformCurrency = platformCurrency
        self.platformTimezone = platformTimezone
        self.cancellationWindowHours = cancellationWindowHours
        self.maxBookingAdvanceDays = maxBookingAdvanceDays
    }

    static let empty = PublicConfig(
        paymentsEnabled: nil,
        paymentProvider: nil,
        platformCurrency: nil,
        platformTimezone: nil,
        cancellationWindowHours: nil,
        maxBookingAdvanceDays: nil
    )
}

struct PublicConfigResponse: Decodable, Sendable {
    let config: PublicConfig
}