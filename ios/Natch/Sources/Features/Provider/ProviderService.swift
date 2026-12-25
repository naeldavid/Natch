import Foundation

/// Provider service for provider dashboard
@MainActor
final class ProviderService: ObservableObject {
    @Published private(set) var profile: ProviderProfile?
    @Published private(set) var services: [Service] = []
    @Published private(set) var dashboard: ProviderDashboard?
    @Published private(set) var payouts: [Payout] = []
    @Published private(set) var earnings: EarningsSummary?
    @Published private(set) var verificationDocuments: [VerificationDocument] = []
    @Published private(set) var paymentAccount: ProviderPaymentAccount?
    @Published private(set) var onboardingLink: StripeOnboardingLink?
    
    @Published var isLoading = false
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    
    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }
    
    // MARK: - Profile
    
    func loadProfile() async {
        isLoading = true
        errorMessage = nil
        
        do {
            self.profile = try await apiClient.request(
                .get("/providers/me"),
                responseType: ProviderProfile.self
            )
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func updateProfile(_ request: ProviderProfileUpdateRequest) async throws -> ProviderProfile {
        let updated = try await apiClient.request(
            .patch("/providers/me", body: try request.asDictionary()),
            responseType: ProviderProfile.self
        )
        self.profile = updated
        return updated
    }
    
    // MARK: - Dashboard
    
    func loadDashboard() async {
        isLoading = true
        errorMessage = nil
        
        do {
            self.dashboard = try await apiClient.request(
                .get("/providers/me/dashboard"),
                responseType: ProviderDashboard.self
            )
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    // MARK: - Services
    
    func loadServices() async {
        isLoading = true
        errorMessage = nil
        
        do {
            let response: PaginatedResponse<Service> = try await apiClient.request(
                .get("/services", query: [
                    URLQueryItem(name: "provider_id", value: profile?.userId)
                ]),
                responseType: PaginatedResponse<Service>.self
            )
            self.services = response.data
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func createService(_ request: CreateServiceRequest) async throws -> Service {
        return try await apiClient.request(
            .post("/services", body: try request.asDictionary()),
            responseType: Service.self
        )
    }
    
    func updateService(_ serviceId: String, _ request: UpdateServiceRequest) async throws -> Service {
        return try await apiClient.request(
            .patch("/services/\(serviceId)", body: try request.asDictionary()),
            responseType: Service.self
        )
    }
    
    func deleteService(_ serviceId: String) async throws {
        try await apiClient.requestVoid(.delete("/services/\(serviceId)"))
        await loadServices()
    }
    
    func uploadServiceImage(_ serviceId: String, _ imageData: Data, _ fileName: String, isPrimary: Bool) async throws -> ServiceImage {
        let file = UploadFile(
            fieldName: "file",
            fileName: fileName,
            mimeType: "image/jpeg",
            data: imageData
        )
        return try await apiClient.uploadRequest(
            .post("/services/\(serviceId)/images", body: ["is_primary": isPrimary]),
            files: [file],
            responseType: ServiceImage.self
        )
    }
    
    // MARK: - Availability
    
    func loadAvailability() async throws -> ProviderAvailability {
        // Combine weekly and unavailable dates
        async let weekly = apiClient.request(
            .get("/providers/me/availability/weekly"),
            responseType: [WeeklyAvailability].self
        )
        async let unavailable = apiClient.request(
            .get("/providers/me/availability/unavailable-dates"),
            responseType: [UnavailableDate].self
        )
        
        let (weeklySchedule, unavailableDates) = try await (weekly, unavailable)
        return ProviderAvailability(
            weeklySchedule: weeklySchedule,
            unavailableDates: unavailableDates,
            bufferMinutes: 15,
            maxBookingAdvanceDays: 90
        )
    }
    
    func addWeeklyAvailability(_ request: WeeklyAvailabilityRequest) async throws -> WeeklyAvailability {
        return try await apiClient.request(
            .post("/providers/me/availability/weekly", body: try request.asDictionary()),
            responseType: WeeklyAvailability.self
        )
    }
    
    func removeWeeklyAvailability(_ availabilityId: String) async throws {
        try await apiClient.requestVoid(.delete("/providers/me/availability/weekly/\(availabilityId)"))
    }
    
    func addUnavailableDates(_ request: UnavailableDatesRequest) async throws -> UnavailableDate {
        return try await apiClient.request(
            .post("/providers/me/availability/unavailable-dates", body: try request.asDictionary()),
            responseType: UnavailableDate.self
        )
    }
    
    func removeUnavailableDates(_ unavailableId: String) async throws {
        try await apiClient.requestVoid(.delete("/providers/me/availability/unavailable-dates/\(unavailableId)"))
    }
    
    // MARK: - Verification
    
    func loadVerificationDocuments() async {
        do {
            self.verificationDocuments = try await apiClient.request(
                .get("/providers/me/verification/documents"),
                responseType: [VerificationDocument].self
            )
        } catch {
            // Silently fail
        }
    }
    
    func submitVerificationDocuments(_ documents: [VerificationDocumentUpload]) async throws -> [VerificationDocument] {
        // This would be multipart upload in real implementation
        return try await apiClient.request(
            .post("/providers/me/verification/documents", body: [
                "documents": try documents.map { try $0.asDictionary() }
            ]),
            responseType: [VerificationDocument].self
        )
    }
    
    // MARK: - Stripe Connect
    
    func createOnboardingLink() async throws -> StripeOnboardingLink {
        let link = try await apiClient.request(
            .post("/providers/me/payment-account/onboarding"),
            responseType: StripeOnboardingLink.self
        )
        self.onboardingLink = link
        return link
    }
    
    func loadPaymentAccountStatus() async {
        do {
            self.paymentAccount = try await apiClient.request(
                .get("/providers/me/payment-account"),
                responseType: ProviderPaymentAccount?.self
            )
        } catch {
            // Silently fail
        }
    }
    
    // MARK: - Payouts & Earnings
    
    func loadPayouts() async {
        do {
            let response: PaginatedResponse<Payout> = try await apiClient.request(
                .get("/providers/me/payouts"),
                responseType: PaginatedResponse<Payout>.self
            )
            self.payouts = response.data
        } catch {
            // Silently fail
        }
    }
    
    func loadEarnings() async {
        do {
            self.earnings = try await apiClient.request(
                .get("/providers/me/earnings"),
                responseType: EarningsSummary.self
            )
        } catch {
            // Silently fail
        }
    }
    
    // MARK: - Booking Management
    
    func loadProviderBookings(status: String? = nil) async {
        var params = [URLQueryItem]()
        if let status = status {
            params.append(URLQueryItem(name: "status", value: status))
        }
        
        do {
            let response: PaginatedResponse<Booking> = try await apiClient.request(
                .get("/bookings", query: params),
                responseType: PaginatedResponse<Booking>.self
            )
            // Update dashboard bookings if needed
        } catch {
            // Silently fail
        }
    }
    
    // MARK: - Reviews
    
    func respondToReview(_ reviewId: String, response: String) async throws {
        try await apiClient.requestVoid(
            .patch("/reviews/\(reviewId)/respond", body: ["provider_response_fr": response])
        )
    }
}

// MARK: - Request Models

struct CreateServiceRequest: Codable {
    let categoryId: String
    let subcategoryId: String?
    let titleFr: String
    let descriptionFr: String
    let pricingModel: Service.PricingModel
    let basePriceXof: Int
    let hourlyRateXof: Int?
    let estimatedDurationMinutes: Int?
    let options: [ServiceOptionRequest]?
    let locations: [ServiceLocationRequest]?
    let weeklyAvailability: [WeeklyAvailabilityRequest]?
}

struct UpdateServiceRequest: Codable {
    let categoryId: String?
    let subcategoryId: String?
    let titleFr: String?
    let descriptionFr: String?
    let pricingModel: Service.PricingModel?
    let basePriceXof: Int?
    let hourlyRateXof: Int?
    let estimatedDurationMinutes: Int?
    let isActive: Bool?
}

struct ServiceOptionRequest: Codable {
    let nameFr: String
    let descriptionFr: String?
    let additionalPriceXof: Int
    let isRequired: Bool
    let displayOrder: Int
}

struct ServiceLocationRequest: Codable {
    let locationType: ServiceLocation.LocationType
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
}

struct WeeklyAvailabilityRequest: Codable {
    let dayOfWeek: Int
    let startTime: String // HH:mm
    let endTime: String // HH:mm
}

struct UnavailableDatesRequest: Codable {
    let startDate: Date
    let endDate: Date
    let reason: String?
}

struct VerificationDocumentUpload: Codable {
    let documentType: VerificationDocument.DocumentType
    let fileUrl: String
    let fileName: String
    let mimeType: String
    let fileSizeBytes: Int
}