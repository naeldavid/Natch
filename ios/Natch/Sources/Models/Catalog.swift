import Foundation

// MARK: - Categories

/// A category node. `GET /services/categories` returns a tree of these
/// (top-level categories with nested `children`).
struct Category: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let parentId: String?
    let nameFr: String
    let slug: String
    let descriptionFr: String?
    let icon: String?
    let imageUrl: String?
    let sortOrder: Int
    let children: [Category]?
    let serviceCount: Int?
}

/// `GET /services/categories` → `{ data: { categories: [...] } }`.
struct CategoryListResponse: Decodable, Sendable {
    let categories: [Category]
}

// MARK: - Services (list)

enum PricingModel: String, Decodable, Encodable, Equatable, Hashable, Sendable {
    case fixed
    case hourly
    case startingFrom = "starting_from"

    var displayName: String {
        switch self {
        case .fixed: return "Prix fixe"
        case .hourly: return "Par heure"
        case .startingFrom: return "À partir de"
        }
    }

    var pricePrefix: String? {
        switch self {
        case .startingFrom: return "À partir de"
        case .hourly: return "par heure"
        default: return nil
        }
    }
}

/// A provider summary embedded in service listings.
struct ServiceProviderSummary: Decodable, Equatable, Sendable {
    let id: String
    let businessName: String
    let city: String?
    let avatarUrl: String?
    let verificationStatus: String
    let averageRating: Double
    let totalReviews: Int

    var isVerified: Bool { verificationStatus == "verified" }
}

/// A compact category reference embedded in listings.
struct CategorySummary: Decodable, Equatable, Sendable {
    let id: String
    let nameFr: String
    let slug: String
}

/// A service as returned by `GET /services` (search/list) and featured/popular.
struct ServiceListItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let titleFr: String
    let descriptionFr: String
    let pricingModel: PricingModel
    let basePriceXof: Int
    let currency: String
    let estimatedDurationMinutes: Int?
    let isFeatured: Bool
    let viewCount: Int
    let primaryImage: String?
    let category: CategorySummary?
    let provider: ServiceProviderSummary?
    let createdAt: Date
    /// Moderation status, present on `GET /services/mine` responses
    /// (`draft`/`pending_review`/`approved`/`rejected`/`suspended`).
    /// Omitted by public list/search responses.
    let moderationStatus: String?
    /// Active flag, present on `GET /services/mine` responses.
    /// Omitted by public list/search responses.
    let isActive: Bool?

    var imageUrl: URL? {
        guard let primaryImage, !primaryImage.isEmpty else { return nil }
        return URL(string: primaryImage)
    }

    init(
        id: String,
        titleFr: String,
        descriptionFr: String,
        pricingModel: PricingModel,
        basePriceXof: Int,
        currency: String,
        estimatedDurationMinutes: Int?,
        isFeatured: Bool,
        viewCount: Int,
        primaryImage: String?,
        category: CategorySummary?,
        provider: ServiceProviderSummary?,
        createdAt: Date,
        moderationStatus: String? = nil,
        isActive: Bool? = nil
    ) {
        self.id = id
        self.titleFr = titleFr
        self.descriptionFr = descriptionFr
        self.pricingModel = pricingModel
        self.basePriceXof = basePriceXof
        self.currency = currency
        self.estimatedDurationMinutes = estimatedDurationMinutes
        self.isFeatured = isFeatured
        self.viewCount = viewCount
        self.primaryImage = primaryImage
        self.category = category
        self.provider = provider
        self.createdAt = createdAt
        self.moderationStatus = moderationStatus
        self.isActive = isActive
    }

    init(from decoder: Decoder) throws {
        // Lenient defaults for display fields; identity + price stay strict so
        // malformed rows fail loudly instead of rendering fake data.
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        titleFr = try container.decode(String.self, forKey: .titleFr)
        descriptionFr = try container.decodeIfPresent(String.self, forKey: .descriptionFr) ?? ""
        pricingModel = try container.decode(PricingModel.self, forKey: .pricingModel)
        basePriceXof = try container.decode(Int.self, forKey: .basePriceXof)
        currency = try container.decodeIfPresent(String.self, forKey: .currency) ?? "XOF"
        estimatedDurationMinutes = try container.decodeIfPresent(Int.self, forKey: .estimatedDurationMinutes)
        isFeatured = try container.decodeIfPresent(Bool.self, forKey: .isFeatured) ?? false
        viewCount = try container.decodeIfPresent(Int.self, forKey: .viewCount) ?? 0
        primaryImage = try container.decodeIfPresent(String.self, forKey: .primaryImage)
        category = try container.decodeIfPresent(CategorySummary.self, forKey: .category)
        provider = try container.decodeIfPresent(ServiceProviderSummary.self, forKey: .provider)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
        moderationStatus = try container.decodeIfPresent(String.self, forKey: .moderationStatus)
        isActive = try container.decodeIfPresent(Bool.self, forKey: .isActive)
    }

    private enum CodingKeys: String, CodingKey {
        case id, titleFr, descriptionFr, pricingModel, basePriceXof, currency
        case estimatedDurationMinutes, isFeatured, viewCount, primaryImage
        case category, provider, createdAt, moderationStatus, isActive
    }
}

/// `GET /services` (search) returns `{ data: [ServiceListItem], meta }`.
typealias ServicePage = Page<ServiceListItem>

/// `GET /services/featured|popular|mine` return `{ data: { services: [...] } }`.
struct ServiceListResponse: Decodable, Sendable {
    let services: [ServiceListItem]
}

/// `POST /services` and `PATCH /services/:id` return `{ data: { service } }`.
struct ServiceMutationResponse: Decodable, Sendable {
    let service: ServiceDetail
}

// MARK: - Service detail

struct ServiceImage: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let imageUrl: String
    let altTextFr: String?
    let isPrimary: Bool
    let displayOrder: Int

    var url: URL? { URL(string: imageUrl) }
}

struct ServicePackage: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let nameFr: String
    let descriptionFr: String?
    let priceXof: Int
    let durationMinutes: Int?
    let isActive: Bool
    let displayOrder: Int
}

struct ServiceAddOn: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let nameFr: String
    let descriptionFr: String?
    let priceXof: Int
    let isActive: Bool
    let displayOrder: Int
}

enum ServiceLocationType: String, Decodable, Encodable, Equatable, Sendable {
    case providerTravels = "provider_travels"
    case customerVisits = "customer_visits"
    case remote
    case specificAddress = "specific_address"
}

struct ServiceLocation: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let locationType: ServiceLocationType
    let addressLine1: String?
    let city: String?
    let region: String?
    let travelFeeXof: Int
    let maxTravelDistanceKm: Double?
    let isPrimary: Bool
}

struct ServiceDetailProvider: Decodable, Equatable, Sendable {
    let id: String
    let businessName: String
    let description: String?
    let city: String?
    let avatarUrl: String?
    let verificationStatus: String
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let isAvailable: Bool

    var isVerified: Bool { verificationStatus == "verified" }
    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

struct RatingBucket: Decodable, Equatable, Sendable {
    let stars: Int
    let count: Int
}

struct ReviewsSummary: Decodable, Equatable, Sendable {
    let averageRating: Double
    let totalReviews: Int
    let distribution: [RatingBucket]
}

/// A full service (`GET /services/:id`), including its components and reviews
/// summary. Returned wrapped as `{ data: { service } }`.
struct ServiceDetail: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let providerId: String
    let categoryId: String
    let titleFr: String
    let descriptionFr: String
    let pricingModel: PricingModel
    let basePriceXof: Int
    let currency: String
    let estimatedDurationMinutes: Int?
    let moderationStatus: String
    let isActive: Bool
    let isFeatured: Bool
    let viewCount: Int
    let createdAt: Date
    let images: [ServiceImage]
    let category: CategorySummary?
    let packages: [ServicePackage]
    let addOns: [ServiceAddOn]
    let locations: [ServiceLocation]
    let provider: ServiceDetailProvider?
    let reviewsSummary: ReviewsSummary

    var primaryImageURL: URL? {
        (images.first(where: { $0.isPrimary }) ?? images.first)?.url
    }
}

/// Envelope for `GET /services/:id` (`{ data: { service } }`).
struct ServiceDetailResponse: Decodable, Sendable {
    let service: ServiceDetail
}

// MARK: - Search parameters

/// Search/filter/sort state for the catalog. Encoded into query items by the
/// catalog repository.
struct ServiceSearchParams: Equatable, Sendable {
    var query: String = ""
    var categoryId: String?
    var minPrice: Int?
    var maxPrice: Int?
    var sort: SortOption = .recent
    var cursor: String?
    var limit: Int = 20

    enum SortOption: String, Equatable, Sendable, CaseIterable {
        case recent
        case priceAsc = "price_asc"
        case priceDesc = "price_desc"
        case rating
        case popular

        var displayName: String {
            switch self {
            case .recent: return "Plus récents"
            case .priceAsc: return "Prix croissant"
            case .priceDesc: return "Prix décroissant"
            case .rating: return "Mieux notés"
            case .popular: return "Populaires"
            }
        }
    }

    var hasActiveFilters: Bool {
        minPrice != nil || maxPrice != nil || categoryId != nil || sort != .recent
    }
}

// MARK: - Service create/edit (provider)

struct ServiceImageInput: Encodable, Sendable {
    let imageUrl: String
    let altTextFr: String?
    let isPrimary: Bool?
}

struct ServicePackageInput: Encodable, Sendable {
    let nameFr: String
    let descriptionFr: String?
    let priceXof: Int
    let durationMinutes: Int?
}

struct ServiceAddOnInput: Encodable, Sendable {
    let nameFr: String
    let descriptionFr: String?
    let priceXof: Int?
}

struct ServiceLocationInput: Encodable, Sendable {
    let locationType: ServiceLocationType
    let city: String?
    let addressLine1: String?
    let travelFeeXof: Int?
    let isPrimary: Bool?
}

/// Body for `POST /services` and `PATCH /services/:id`.
struct ServiceInput: Encodable, Sendable {
    var categoryId: String?
    var titleFr: String?
    var descriptionFr: String?
    var pricingModel: PricingModel?
    var basePriceXof: Int?
    var estimatedDurationMinutes: Int?
    var images: [ServiceImageInput]?
    var packages: [ServicePackageInput]?
    var addOns: [ServiceAddOnInput]?
    var locations: [ServiceLocationInput]?
}

// MARK: - Availability slots

/// A bookable slot from `compute_available_slots` (via the availability endpoints).
struct AvailabilitySlot: Decodable, Equatable, Identifiable, Sendable {
    let slotStart: Date
    let slotEnd: Date

    var id: String { ISO8601DateFormatter().string(from: slotStart) }
}

struct SlotListResponse: Decodable, Sendable {
    let slots: [AvailabilitySlot]
}