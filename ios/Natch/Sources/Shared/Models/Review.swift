import Foundation

/// Review model
struct Review: Codable, Identifiable, Equatable {
    let id: String
    let bookingId: String
    let customerId: String
    let providerId: String
    let serviceId: String
    let rating: Int // 1-5
    let commentFr: String?
    let providerResponseFr: String?
    let providerRespondedAt: Date?
    let isPublic: Bool
    let createdAt: Date
    let updatedAt: Date
    
    // Relations
    let customer: UserSummary?
    let service: ServiceSummary?
    
    var hasResponse: Bool {
        providerResponseFr != nil && !providerResponseFr!.isEmpty
    }
}

struct ServiceSummary: Codable, Equatable {
    let id: String
    let titleFr: String
}

/// Create review request
struct CreateReviewRequest: Codable {
    let rating: Int
    let commentFr: String
}

/// Provider review response request
struct ReviewResponseRequest: Codable {
    let providerResponseFr: String
}

/// Review summary for provider
struct ReviewSummary: Codable, Equatable {
    let averageRating: Double
    let total: Int
    let distribution: RatingDistribution
}

struct RatingDistribution: Codable, Equatable {
    let five: Int
    let four: Int
    let three: Int
    let two: Int
    let one: Int
}