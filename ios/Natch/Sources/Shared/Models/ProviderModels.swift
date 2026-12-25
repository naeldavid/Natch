import Foundation

/// Provider profile model
struct ProviderProfile: Codable, Identifiable, Equatable {
    let userId: String
    let businessName: String?
    let description: String?
    let verificationStatus: VerificationStatus
    let verificationSubmittedAt: Date?
    let verificationApprovedAt: Date?
    let verificationRejectedAt: Date?
    let verificationRejectionReason: String?
    let verifiedByAdminId: String?
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let responseTimeMinutes: Int
    let isAvailable: Bool
    let coverageRadiusKm: Int
    let baseLatitude: Double?
    let baseLongitude: Double?
    let createdAt: Date
    let updatedAt: Date
    
    // Relations
    let user: User?
    let paymentAccount: ProviderPaymentAccount?
    let services: [Service]?
    let verificationDocuments: [VerificationDocument]?
    let availability: ProviderAvailability?
    let dashboard: ProviderDashboard?
    
    var id: String { userId }
    
    enum VerificationStatus: String, Codable, CaseIterable {
        case unverified = "unverified"
        case pendingVerification = "pending_verification"
        case verified = "verified"
        case suspended = "suspended"
        
        var displayName: String {
            switch self {
            case .unverified: return "Non vérifié"
            case .pendingVerification: return "En attente de vérification"
            case .verified: return "Vérifié"
            case .suspended: return "Suspendu"
            }
        }
    }
}

/// Provider payment account
struct ProviderPaymentAccount: Codable, Equatable {
    let id: String
    let providerId: String
    let stripeAccountId: String
    let accountType: String
    let onboardingComplete: Bool
    let chargesEnabled: Bool
    let payoutsEnabled: Bool
    let detailsSubmitted: Bool
    let requirementsCurrentlyDue: [String]
    let requirementsEventuallyDue: [String]
    let requirementsPastDue: [String]
    let lastSyncedAt: Date?
    let createdAt: Date
    let updatedAt: Date
    
    var isReadyForPayouts: Bool {
        onboardingComplete && chargesEnabled && payoutsEnabled
    }
}

/// Verification document
struct VerificationDocument: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let documentType: DocumentType
    let fileUrl: String
    let fileName: String
    let mimeType: String
    let fileSizeBytes: Int
    let status: DocumentStatus
    let reviewedByAdminId: String?
    let reviewedAt: Date?
    let rejectionReason: String?
    let createdAt: Date
    
    enum DocumentType: String, Codable, CaseIterable {
        case idCard = "id_card"
        case businessLicense = "business_license"
        case insurance = "insurance"
        case certification = "certification"
        
        var displayName: String {
            switch self {
            case .idCard: return "Pièce d'identité"
            case .businessLicense: return "Licence d'activité"
            case .insurance: return "Assurance"
            case .certification: return "Certification"
            }
        }
        
        var required: Bool {
            switch self {
            case .idCard: return true
            case .businessLicense: return true
            case .insurance: return false
            case .certification: return false
            }
        }
    }
    
    enum DocumentStatus: String, Codable, CaseIterable {
        case pending = "pending"
        case approved = "approved"
        case rejected = "rejected"
        
        var displayName: String {
            switch self {
            case .pending: return "En attente"
            case .approved: return "Approuvé"
            case .rejected: return "Rejeté"
            }
        }
    }
    
    var fileURL: URL? {
        URL(string: fileUrl)
    }
}

/// Provider availability
struct ProviderAvailability: Codable, Equatable {
    let weeklySchedule: [WeeklyAvailability]
    let unavailableDates: [UnavailableDate]
    let bufferMinutes: Int?
    let maxBookingAdvanceDays: Int?
}

struct WeeklyAvailability: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let dayOfWeek: Int
    let startTime: String
    let endTime: String
    let isActive: Bool
    let createdAt: Date
    let updatedAt: Date
    
    var dayName: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        return formatter.weekdaySymbols[dayOfWeek].capitalized
    }
    
    var timeRange: String {
        "\(startTime) - \(endTime)"
    }
}

struct UnavailableDate: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let startDate: Date
    let endDate: Date
    let reason: String?
    let isRecurring: Bool
    let createdAt: Date
}

/// Provider dashboard data
struct ProviderDashboard: Codable, Equatable {
    let todayBookings: [BookingSummary]
    let pendingBookings: [BookingSummary]
    let upcomingBookings: [BookingSummary]
    let earnings: ProviderEarnings
    let recentReviews: [Review]
}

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
            address: "",
            price: totalAmountXof
        )
    }
}

struct ServiceSummary: Codable, Equatable {
    let id: String
    let titleFr: String
    let primaryImageUrl: String?
}

struct ProviderEarnings: Codable, Equatable {
    let totalEarningsXof: Int
    let pendingPayoutsXof: Int
    let availableBalanceXof: Int
    let thisMonthXof: Int
    let lastPayoutAt: Date?
    
    var formattedTotalEarnings: String { totalEarningsXof.formattedXOF() }
    var formattedPendingPayouts: String { pendingPayoutsXof.formattedXOF() }
    var formattedAvailableBalance: String { availableBalanceXof.formattedXOF() }
    var formattedThisMonth: String { thisMonthXof.formattedXOF() }
}

/// Payout model
struct Payout: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let paymentId: String
    let stripeTransferId: String?
    let amountXof: Int
    let currency: String
    let status: PayoutStatus
    let initiatedAt: Date
    let paidAt: Date?
    let failedAt: Date?
    let failureReason: String?
    let retryCount: Int
    let lastRetryAt: Date?
    let metadata: [String: String]
    let createdAt: Date
    let updatedAt: Date
    
    enum PayoutStatus: String, Codable, CaseIterable {
        case pending = "pending"
        case processing = "processing"
        case paid = "paid"
        case failed = "failed"
        case cancelled = "cancelled"
        
        var displayName: String {
            switch self {
            case .pending: return "En attente"
            case .processing: return "En cours"
            case .paid: return "Payé"
            case .failed: return "Échoué"
            case .cancelled: return "Annulé"
            }
        }
    }
    
    var formattedAmount: String {
        amountXof.formattedXOF()
    }
}

/// Provider registration request
struct ProviderRegistrationRequest: Codable {
    let businessName: String
    let description: String
    let coverageRadiusKm: Int
    let baseLatitude: Double
    let baseLongitude: Double
}

/// Provider profile update request
struct ProviderProfileUpdateRequest: Codable {
    let businessName: String?
    let description: String?
    let coverageRadiusKm: Int?
    let baseLatitude: Double?
    let baseLongitude: Double?
    let isAvailable: Bool?
}

/// Stripe onboarding link response
struct StripeOnboardingLink: Codable {
    let onboardingUrl: String
    let expiresAt: Date
}