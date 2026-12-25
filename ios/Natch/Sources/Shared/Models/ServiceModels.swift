import Foundation

/// Category model
struct Category: Codable, Identifiable, Equatable {
    let id: String
    let nameFr: String
    let slug: String
    let descriptionFr: String?
    let iconName: String?
    let imageUrl: String?
    let displayOrder: Int
    let isActive: Bool
    let parentCategoryId: String?
    let subcategories: [Category]?
    
    var icon: String {
        iconName ?? "square.grid.2x2"
    }
    
    var imageURL: URL? {
        guard let urlString = imageUrl else { return nil }
        return URL(string: urlString)
    }
}

/// Service model for listings
struct Service: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let categoryId: String
    let subcategoryId: String?
    let titleFr: String
    let descriptionFr: String
    let pricingModel: PricingModel
    let basePriceXof: Int
    let hourlyRateXof: Int?
    let estimatedDurationMinutes: Int?
    let isActive: Bool
    let isFeatured: Bool
    let viewCount: Int
    let createdAt: Date
    let updatedAt: Date
    
    // Relations
    let provider: ProviderSummary?
    let category: Category?
    let subcategory: Category?
    let images: [ServiceImage]?
    let options: [ServiceOption]?
    let locations: [ServiceLocation]?
    let availability: ServiceAvailability?
    let reviewsSummary: ReviewsSummary?
    let isFavorite: Bool?
    
    enum PricingModel: String, Codable, CaseIterable {
        case fixed = "fixed"
        case hourly = "hourly"
        case startingFrom = "starting_from"
        case customQuote = "custom_quote"
        
        var displayName: String {
            switch self {
            case .fixed: return "Prix fixe"
            case .hourly: return "Par heure"
            case .startingFrom: return "À partir de"
            case .customQuote: return "Sur devis"
            }
        }
    }
    
    var formattedBasePrice: String {
        basePriceXof.formattedXOF()
    }
    
    var formattedHourlyRate: String? {
        hourlyRateXof?.formattedXOF()
    }
    
    var primaryImageURL: URL? {
        images?.first(where: { $0.isPrimary })?.url ?? images?.first?.url
    }
}

struct ServiceImage: Codable, Identifiable, Equatable {
    let id: String
    let serviceId: String
    let imageUrl: String
    let displayOrder: Int
    let isPrimary: Bool
    let createdAt: Date
    
    var url: URL? {
        URL(string: imageUrl)
    }
}

struct ServiceOption: Codable, Identifiable, Equatable {
    let id: String
    let serviceId: String
    let nameFr: String
    let descriptionFr: String?
    let additionalPriceXof: Int
    let isRequired: Bool
    let displayOrder: Int
    let createdAt: Date
    
    var formattedAdditionalPrice: String {
        additionalPriceXof.formattedXOF()
    }
}

struct ServiceLocation: Codable, Identifiable, Equatable {
    let id: String
    let serviceId: String
    let locationType: LocationType
    let addressLine1: String?
    let addressLine2: String?
    let city: String?
    let region: String?
    let postalCode: String?
    let country: String
    let latitude: Double?
    let longitude: Double?
    let travelFeeXof: Int
    let maxTravelDistanceKm: Int?
    let isPrimary: Bool
    let createdAt: Date
    
    enum LocationType: String, Codable, CaseIterable {
        case providerTravels = "provider_travels"
        case customerVisits = "customer_visits"
        case remote = "remote"
        case specificAddress = "specific_address"
        
        var displayName: String {
            switch self {
            case .providerTravels: return "Le prestataire se déplace"
            case .customerVisits: return "Le client se déplace"
            case .remote: return "À distance"
            case .specificAddress: return "Adresse spécifique"
            }
        }
    }
    
    var formattedTravelFee: String {
        travelFeeXof.formattedXOF()
    }
}

struct ServiceAvailability: Codable, Equatable {
    let weeklySchedule: [WeeklyAvailability]
    let unavailableDates: [UnavailableDate]
    let bufferMinutes: Int?
    let maxBookingAdvanceDays: Int?
}

struct WeeklyAvailability: Codable, Identifiable, Equatable {
    let id: String
    let providerId: String
    let dayOfWeek: Int // 0 = Sunday
    let startTime: String // HH:mm
    let endTime: String // HH:mm
    let isActive: Bool
    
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

struct ReviewsSummary: Codable, Equatable {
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

/// Provider summary for service listings
struct ProviderSummary: Codable, Identifiable, Equatable {
    let id: String
    let businessName: String
    let avatarUrl: String?
    let verificationStatus: ProviderVerificationStatus
    let averageRating: Double
    let totalReviews: Int
    let totalCompletedBookings: Int
    let responseTimeMinutes: Int
    let description: String?
    let distanceKm: Double?
    
    var avatarURL: URL? {
        guard let urlString = avatarUrl else { return nil }
        return URL(string: urlString)
    }
    
    var isVerified: Bool {
        verificationStatus == .verified
    }
}

enum ProviderVerificationStatus: String, Codable, CaseIterable {
    case unverified = "unverified"
    case pendingVerification = "pending_verification"
    case verified = "verified"
    case suspended = "suspended"
    
    var displayName: String {
        switch self {
        case .unverified: return "Non vérifié"
        case .pendingVerification: return "En attente"
        case .verified: return "Vérifié"
        case .suspended: return "Suspendu"
        }
    }
}

/// Marketplace search/filter parameters
struct ServiceSearchParams: Equatable {
    var query: String = ""
    var categoryId: String?
    var subcategoryId: String?
    var providerId: String?
    var minPrice: Int?
    var maxPrice: Int?
    var minRating: Int?
    var latitude: Double?
    var longitude: Double?
    var radiusKm: Int = 50
    var sort: SortOption = .relevance
    var cursor: String?
    var limit: Int = 20
    
    enum SortOption: String, CaseIterable {
        case relevance = "relevance"
        case priceAsc = "price_asc"
        case priceDesc = "price_desc"
        case rating = "rating"
        case distance = "distance"
        case newest = "newest"
        
        var displayName: String {
            switch self {
            case .relevance: return "Pertinence"
            case .priceAsc: return "Prix croissant"
            case .priceDesc: return "Prix décroissant"
            case .rating: return "Mieux notés"
            case .distance: return "Plus proches"
            case .newest: return "Plus récents"
            }
        }
    }
    
    var queryItems: [URLQueryItem] {
        var items: [URLQueryItem] = []
        
        if !query.isEmpty { items.append(URLQueryItem(name: "q", value: query)) }
        if let categoryId { items.append(URLQueryItem(name: "category_id", value: categoryId)) }
        if let subcategoryId { items.append(URLQueryItem(name: "subcategory_id", value: subcategoryId)) }
        if let providerId { items.append(URLQueryItem(name: "provider_id", value: providerId)) }
        if let minPrice { items.append(URLQueryItem(name: "min_price", value: "\(minPrice)")) }
        if let maxPrice { items.append(URLQueryItem(name: "max_price", value: "\(maxPrice)")) }
        if let minRating { items.append(URLQueryItem(name: "rating", value: "\(minRating)")) }
        if let latitude { items.append(URLQueryItem(name: "latitude", value: "\(latitude)")) }
        if let longitude { items.append(URLQueryItem(name: "longitude", value: "\(longitude)")) }
        items.append(URLQueryItem(name: "radius_km", value: "\(radiusKm)"))
        items.append(URLQueryItem(name: "sort", value: sort.rawValue))
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        items.append(URLQueryItem(name: "limit", value: "\(limit)"))
        
        return items
    }
}

/// Paginated response
struct PaginatedResponse<T: Codable>: Codable {
    let data: [T]
    let meta: PaginationMeta
}

struct PaginationMeta: Codable {
    let pagination: PaginationInfo
}

struct PaginationInfo: Codable {
    let cursor: String?
    let hasMore: Bool
    let limit: Int
}

/// Service list item for UI
struct ServiceListItem: Identifiable, Equatable {
    let id: String
    let title: String
    let categoryName: String
    let providerName: String
    let providerAvatarUrl: URL?
    let providerVerified: Bool
    let imageUrl: URL?
    let rating: Double
    let reviewCount: Int
    let price: Int
    let priceUnit: String?
    let isFavorite: Bool
    
    var formattedPrice: String {
        price.formattedXOF()
    }
}

struct ProviderListItem: Identifiable, Equatable {
    let id: String
    let businessName: String
    let description: String?
    let avatarUrl: URL?
    let isVerified: Bool
    let categories: [String]
    let rating: Double
    let reviewCount: Int
    let completedJobs: Int
}