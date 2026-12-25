import Foundation

/// Booking service for customers and providers
@MainActor
final class BookingService: ObservableObject {
    @Published private(set) var customerBookings: [Booking] = []
    @Published private(set) var providerBookings: [Booking] = []
    @Published private(set) var currentBooking: Booking?
    @Published private(set) var availableSlots: [TimeSlot] = []
    
    @Published var isLoading = false
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    
    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }
    
    // MARK: - Customer Bookings
    
    func loadCustomerBookings(status: String? = nil) async {
        isLoading = true
        errorMessage = nil
        
        var params = [URLQueryItem]()
        if let status = status {
            params.append(URLQueryItem(name: "status", value: status))
        }
        params.append(URLQueryItem(name: "role", value: "customer"))
        
        do {
            let response: PaginatedResponse<Booking> = try await apiClient.request(
                .get("/bookings", query: params),
                responseType: PaginatedResponse<Booking>.self
            )
            self.customerBookings = response.data
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func loadProviderBookings(status: String? = nil) async {
        isLoading = true
        errorMessage = nil
        
        var params = [URLQueryItem]()
        if let status = status {
            params.append(URLQueryItem(name: "status", value: status))
        }
        params.append(URLQueryItem(name: "role", value: "provider"))
        
        do {
            let response: PaginatedResponse<Booking> = try await apiClient.request(
                .get("/bookings", query: params),
                responseType: PaginatedResponse<Booking>.self
            )
            self.providerBookings = response.data
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func getBookingDetail(_ bookingId: String) async throws -> Booking {
        return try await apiClient.request(
            .get("/bookings/\(bookingId)"),
            responseType: Booking.self
        )
    }
    
    // MARK: - Booking Creation
    
    func createBooking(_ request: CreateBookingRequest) async throws -> BookingActionResponse {
        isLoading = true
        errorMessage = nil
        
        do {
            let response: BookingActionResponse = try await apiClient.request(
                .post("/bookings", body: try request.asDictionary()),
                responseType: BookingActionResponse.self
            )
            isLoading = false
            return response
        } catch {
            isLoading = false
            throw error
        }
    }
    
    // MARK: - Booking Actions (Customer)
    
    func cancelBooking(_ bookingId: String, reason: String) async throws -> Booking {
        let response: BookingActionResponse = try await apiClient.request(
            .patch("/bookings/\(bookingId)/cancel", body: ["reason": reason]),
            responseType: BookingActionResponse.self
        )
        await loadCustomerBookings()
        return response.booking
    }
    
    func rescheduleBooking(_ bookingId: String, newStartAt: Date, reason: String) async throws -> Booking {
        let response: BookingActionResponse = try await apiClient.request(
            .patch("/bookings/\(bookingId)/reschedule", body: [
                "new_start_at": ISO8601DateFormatter().string(from: newStartAt),
                "reason": reason
            ]),
            responseType: BookingActionResponse.self
        )
        await loadCustomerBookings()
        return response.booking
    }
    
    // MARK: - Booking Actions (Provider)
    
    func confirmBooking(_ bookingId: String, notes: String?) async throws -> Booking {
        let response: BookingActionResponse = try await apiClient.request(
            .patch("/bookings/\(bookingId)/confirm", body: ["provider_notes": notes ?? ""]),
            responseType: BookingActionResponse.self
        )
        await loadProviderBookings()
        return response.booking
    }
    
    func startBooking(_ bookingId: String) async throws -> Booking {
        let response: BookingActionResponse = try await apiClient.request(
            .patch("/bookings/\(bookingId)/start", body: [:]),
            responseType: BookingActionResponse.self
        )
        await loadProviderBookings()
        return response.booking
    }
    
    func completeBooking(_ bookingId: String) async throws -> Booking {
        let response: BookingActionResponse = try await apiClient.request(
            .patch("/bookings/\(bookingId)/complete", body: [:]),
            responseType: BookingActionResponse.self
        )
        await loadProviderBookings()
        return response.booking
    }
    
    // MARK: - Availability
    
    func getAvailableSlots(for serviceId: String, date: Date) async throws -> [TimeSlot] {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        let dateString = formatter.string(from: date)
        
        let response: [TimeSlot] = try await apiClient.request(
            .get("/services/\(serviceId)/availability", query: [
                URLQueryItem(name: "date", value: dateString)
            ]),
            responseType: [TimeSlot].self
        )
        
        self.availableSlots = response
        return response
    }
    
    // MARK: - Payment
    
    func createPaymentIntent(bookingId: String, paymentMethod: PaymentMethodType) async throws -> ClientPaymentIntent {
        return try await apiClient.request(
            .post("/payments/intent", body: [
                "booking_id": bookingId,
                "payment_method_type": paymentMethod.rawValue,
                "idempotency_key": UUID().uuidString
            ]),
            responseType: ClientPaymentIntent.self
        )
    }
    
    // MARK: - Reviews
    
    func createReview(bookingId: String, rating: Int, comment: String) async throws -> Review {
        return try await apiClient.request(
            .post("/bookings/\(bookingId)/review", body: [
                "rating": rating,
                "comment_fr": comment
            ]),
            responseType: Review.self
        )
    }
    
    // MARK: - Conversation
    
    func getConversation(for bookingId: String) async throws -> Conversation? {
        // Would need to fetch from messaging service
        return nil
    }
}

struct TimeSlot: Codable, Identifiable, Equatable {
    let id: String
    let startTime: Date
    let endTime: Date
    let isAvailable: Bool
    
    var formattedTime: String {
        let formatter = DateFormatter()
        formatter.timeStyle = .short
        formatter.locale = Locale(identifier: "fr_FR")
        return "\(formatter.string(from: startTime)) - \(formatter.string(from: endTime))"
    }
}