import Foundation

// MARK: - Review

/// A service reference embedded in a review.
struct ReviewServiceRef: Decodable, Equatable, Sendable {
    let id: String
    let titleFr: String
}

/// The review author (customer), as mapped by the backend.
struct ReviewCustomer: Decodable, Equatable, Sendable {
    let displayName: String
    let avatarUrl: String?

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

/// A review as returned by the public list, `/reviews/mine` and
/// `/reviews/provider`. `service` and `customer` are optional so the same
/// model decodes both the mapped public shape and raw rows.
struct ReviewListItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let rating: Int
    let titleFr: String?
    let commentFr: String?
    let providerResponse: String?
    let respondedAt: Date?
    let createdAt: Date
    let service: ReviewServiceRef?
    let customer: ReviewCustomer?

    var hasProviderResponse: Bool {
        guard let providerResponse else { return false }
        return !providerResponse.isEmpty
    }

    var authorName: String { customer?.displayName ?? "Client" }
}

/// `GET /reviews` → `{ data: [ReviewListItem], meta }`.
typealias ReviewPage = Page<ReviewListItem>

/// `GET /reviews/mine` and `/reviews/provider` → `{ data: { reviews } }`.
struct ReviewListResponse: Decodable, Sendable {
    let reviews: [ReviewListItem]
}

/// `POST /reviews` → `{ data: { review } }`.
struct ReviewMutationResponse: Decodable, Sendable {
    let review: ReviewListItem
}

// MARK: - Requests

struct CreateReviewInput: Encodable, Sendable {
    let bookingId: String
    let rating: Int
    let titleFr: String?
    let commentFr: String?
}

struct RespondReviewInput: Encodable, Sendable {
    let response: String
}

enum ReviewReportReason: String, Encodable, Sendable {
    case inappropriate
    case spam
    case fake
    case harassment
    case other
}

struct ReportReviewInput: Encodable, Sendable {
    let reason: ReviewReportReason
    let details: String?
}

/// `POST /reviews/:id/report` → `{ data: { ok } }`.
struct ReportResult: Decodable, Equatable, Sendable {
    let ok: Bool
}