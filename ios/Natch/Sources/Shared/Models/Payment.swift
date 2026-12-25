import Foundation

/// Payment method types
enum PaymentMethodType: String, Codable, CaseIterable {
    case card = "card"
    case applePay = "apple_pay"
    case orangeMoney = "orange_money"
    case wave = "wave"
    case bankTransfer = "bank_transfer"
    case paydunya = "paydunya"
    
    var displayName: String {
        switch self {
        case .card: return "Carte bancaire"
        case .applePay: return "Apple Pay"
        case .orangeMoney: return "Orange Money"
        case .wave: return "Wave"
        case .bankTransfer: return "Virement bancaire"
        case .paydunya: return "PayDunya"
        }
    }
    
    var icon: String {
        switch self {
        case .card: return "creditcard.fill"
        case .applePay: return "applelogo"
        case .orangeMoney: return "antenna.radiowaves.left.and.right"
        case .wave: return "waveform"
        case .bankTransfer: return "building.columns.fill"
        case .paydunya: return "p.circle.fill"
        }
    }
}

/// Payment intent for client-side
struct ClientPaymentIntent: Codable {
    let paymentId: String
    let clientSecret: String
    let amountXof: Int
    let publishableKey: String
    let paymentMethodTypes: [PaymentMethodType]
}

/// Payment confirmation result
struct PaymentConfirmationResult: Codable {
    let success: Bool
    let paymentId: String
    let status: Payment.PaymentStatus
    let errorMessage: String?
}

/// Payout summary for provider
struct PayoutSummary: Codable, Equatable {
    let id: String
    let bookingNumber: String
    let amountXof: Int
    let status: Payout.PayoutStatus
    let initiatedAt: Date
    let paidAt: Date?
    
    var formattedAmount: String {
        amountXof.formattedXOF()
    }
}

/// Earnings summary
struct EarningsSummary: Codable, Equatable {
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

/// Commission breakdown
struct CommissionBreakdown: Codable, Equatable {
    let servicePriceXof: Int
    let platformCommissionRate: Double
    let platformCommissionXof: Int
    let providerAmountXof: Int
    let stripeFeesXof: Int?
    let totalCustomerPaysXof: Int
    
    var formattedServicePrice: String { servicePriceXof.formattedXOF() }
    var formattedPlatformCommission: String { platformCommissionXof.formattedXOF() }
    var formattedProviderAmount: String { providerAmountXof.formattedXOF() }
    var formattedStripeFees: String? { stripeFeesXof?.formattedXOF() }
    var formattedTotalCustomerPays: String { totalCustomerPaysXof.formattedXOF() }
}