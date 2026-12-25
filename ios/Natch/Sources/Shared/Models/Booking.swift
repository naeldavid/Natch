import Foundation

/// Booking model
struct Booking: Codable, Identifiable, Equatable {
    let id: String
    let bookingNumber: String
    let customerId: String
    let providerId: String
    let serviceId: String
    let status: BookingStatus
    let scheduledStartAt: Date
    let scheduledEndAt: Date
    let actualStartAt: Date?
    let actualEndAt: Date?
    let serviceAddress: Address?
    let customerNotes: String?
    let providerNotes: String?
    let cancellationReason: String?
    let cancelledBy: String?
    let cancelledAt: Date?
    let confirmedAt: Date?
    let completedAt: Date?
    let disputeId: String?
    let createdAt: Date
    let updatedAt: Date
    
    // Relations
    let service: Service?
    let customer: UserSummary?
    let provider: ProviderSummary?
    let payment: Payment?
    let statusHistory: [BookingStatusHistory]?
    let conversationId: String?
    
    enum BookingStatus: String, Codable, CaseIterable {
        case pending = "pending"
        case confirmed = "confirmed"
        case inProgress = "in_progress"
        case completed = "completed"
        case cancelledByCustomer = "cancelled_by_customer"
        case cancelledByProvider = "cancelled_by_provider"
        case cancelledByAdmin = "cancelled_by_admin"
        case disputed = "disputed"
        
        var displayName: String {
            switch self {
            case .pending: return "En attente"
            case .confirmed: return "Confirmé"
            case .inProgress: return "En cours"
            case .completed: return "Terminé"
            case .cancelledByCustomer: return "Annulé par le client"
            case .cancelledByProvider: return "Annulé par le prestataire"
            case .cancelledByAdmin: return "Annulé par l'admin"
            case .disputed: return "Litige"
            }
        }
        
        var isActive: Bool {
            [.pending, .confirmed, .inProgress].contains(self)
        }
        
        var isFinal: Bool {
            [.completed, .cancelledByCustomer, .cancelledByProvider, .cancelledByAdmin, .disputed].contains(self)
        }
        
        var canCancel: Bool {
            [.pending, .confirmed].contains(self)
        }
        
        var canReschedule: Bool {
            [.pending, .confirmed].contains(self)
        }
        
        var canStart: Bool {
            self == .confirmed
        }
        
        var canComplete: Bool {
            self == .inProgress
        }
    }
}

struct BookingStatusHistory: Codable, Identifiable, Equatable {
    let id: String
    let bookingId: String
    let fromStatus: Booking.BookingStatus?
    let toStatus: Booking.BookingStatus
    let changedBy: String
    let reason: String?
    let createdAt: Date
}

struct UserSummary: Codable, Identifiable, Equatable {
    let id: String
    let email: String
    let profile: UserProfileSummary?
}

struct UserProfileSummary: Codable, Equatable {
    let firstName: String
    let lastName: String
    let avatarUrl: String?
    
    var fullName: String {
        "\(firstName) \(lastName)"
    }
}

/// Booking creation request
struct CreateBookingRequest: Codable {
    let serviceId: String
    let scheduledStartAt: Date
    let addressId: String?
    let address: AddressRequest?
    let customerNotes: String?
    let selectedOptions: [String]
    let idempotencyKey: String
}

struct AddressRequest: Codable {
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
}

/// Booking action requests
struct CancelBookingRequest: Codable {
    let reason: String
}

struct RescheduleBookingRequest: Codable {
    let newStartAt: Date
    let reason: String
}

struct BookingActionResponse: Codable {
    let booking: Booking
}

/// Payment model
struct Payment: Codable, Identifiable, Equatable {
    let id: String
    let bookingId: String
    let stripePaymentIntentId: String
    let stripeChargeId: String?
    let amountXof: Int
    let currency: String
    let status: PaymentStatus
    let paymentMethodType: String?
    let customerEmail: String?
    let feesXof: Int
    let netAmountXof: Int
    let commissionRate: Double
    let commissionAmountXof: Int
    let providerAmountXof: Int
    let metadata: [String: String]
    let paidAt: Date?
    let failedAt: Date?
    let failureReason: String?
    let refundedAmountXof: Int
    let createdAt: Date
    let updatedAt: Date
    
    enum PaymentStatus: String, Codable, CaseIterable {
        case pending = "pending"
        case processing = "processing"
        case succeeded = "succeeded"
        case failed = "failed"
        case cancelled = "cancelled"
        case refunded = "refunded"
        case partiallyRefunded = "partially_refunded"
        
        var displayName: String {
            switch self {
            case .pending: return "En attente"
            case .processing: return "En cours"
            case .succeeded: return "Réussi"
            case .failed: return "Échoué"
            case .cancelled: return "Annulé"
            case .refunded: return "Remboursé"
            case .partiallyRefunded: return "Partiellement remboursé"
            }
        }
    }
    
    var formattedAmount: String {
        amountXof.formattedXOF()
    }
    
    var formattedCommission: String {
        commissionAmountXof.formattedXOF()
    }
    
    var formattedProviderAmount: String {
        providerAmountXof.formattedXOF()
    }
}

/// Payment intent for client-side payment
struct PaymentIntentResponse: Codable {
    let paymentId: String
    let clientSecret: String
    let amountXof: Int
}

/// Refund request
struct RefundRequest: Codable {
    let amountXof: Int
    let reason: RefundReason
}

enum RefundReason: String, Codable, CaseIterable {
    case customerRequest = "customer_request"
    case providerCancelled = "provider_cancelled"
    case adminAction = "admin_action"
    case disputeResolution = "dispute_resolution"
}

/// Provider booking summary
struct BookingSummary: Codable, Identifiable, Equatable {
    let id: String
    let bookingNumber: String
    let status: Booking.BookingStatus
    let scheduledStartAt: Date
    let scheduledEndAt: Date
    let service: ServiceSummary
    let customer: UserSummary
    let totalAmountXof: Int
    let canCancel: Bool
    let canReschedule: Bool
    
    var formattedTotalAmount: String {
        totalAmountXof.formattedXOF()
    }
    
    func toListItem() -> BookingListItem {
        BookingListItem(
            id: id,
            bookingNumber: bookingNumber,
            serviceTitle: service.titleFr,
            providerName: "Prestataire",
            status: status,
            date: scheduledStartAt,
            startTime: scheduledStartAt,
            endTime: scheduledEndAt,
            address: serviceAddress?.formattedAddress ?? "",
            price: totalAmountXof
        )
    }
}

struct ServiceSummary: Codable, Equatable {
    let id: String
    let titleFr: String
    let primaryImageUrl: String?
}

/// Booking list item for UI
struct BookingListItem: Identifiable, Equatable {
    let id: String
    let bookingNumber: String
    let serviceTitle: String
    let providerName: String
    let status: StatusBadge.BookingStatus
    let date: Date
    let startTime: Date
    let endTime: Date
    let address: String
    let price: Int
    
    var formattedDate: String {
        date.formatted(.dateTime.day().month(.wide).year().locale(Locale(identifier: "fr_FR")))
    }
    
    var formattedTime: String {
        "\(startTime.formatted(.dateTime.hour().minute())) - \(endTime.formatted(.dateTime.hour().minute()))"
    }
    
    var formattedPrice: String {
        price.formattedXOF()
    }
}

struct StatusBadge {
    enum BookingStatus: String, CaseIterable {
        case pending, confirmed, inProgress, completed, cancelled, disputed
        
        var label: String {
            switch self {
            case .pending: return "En attente"
            case .confirmed: return "Confirmé"
            case .inProgress: return "En cours"
            case .completed: return "Terminé"
            case .cancelled: return "Annulé"
            case .disputed: return "Litige"
            }
        }
        
        var color: Color {
            switch self {
            case .pending: return .warning
            case .confirmed: return .primary
            case .inProgress: return .accent
            case .completed: return .success
            case .cancelled: return .error
            case .disputed: return .error
            }
        }
        
        var backgroundColor: Color {
            switch self {
            case .pending: return .warningLight
            case .confirmed: return .primaryLight
            case .inProgress: return .accent.opacity(0.15)
            case .completed: return .successLight
            case .cancelled: return .errorLight
            case .disputed: return .errorLight
            }
        }
    }
}