import Foundation

/// Profile service for user profile management
@MainActor
final class ProfileService: ObservableObject {
    @Published private(set) var addresses: [Address] = []
    @Published private(set) var notificationPreferences: User.NotificationPreferences = User.NotificationPreferences()
    
    @Published var isLoading = false
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    
    init(apiClient: APIClient) {
        self.apiClient = apiClient
    }
    
    // MARK: - Addresses
    
    func loadAddresses() async {
        isLoading = true
        errorMessage = nil
        
        do {
            self.addresses = try await apiClient.request(
                .get("/users/me/addresses"),
                responseType: [Address].self
            )
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func createAddress(_ request: CreateAddressRequest) async throws -> Address {
        let address = try await apiClient.request(
            .post("/users/me/addresses", body: try request.asDictionary()),
            responseType: Address.self
        )
        addresses.append(address)
        return address
    }
    
    func updateAddress(_ addressId: String, _ request: UpdateAddressRequest) async throws -> Address {
        let address = try await apiClient.request(
            .patch("/users/me/addresses/\(addressId)", body: try request.asDictionary()),
            responseType: Address.self
        )
        if let index = addresses.firstIndex(where: { $0.id == addressId }) {
            addresses[index] = address
        }
        return address
    }
    
    func deleteAddress(_ addressId: String) async throws {
        try await apiClient.requestVoid(.delete("/users/me/addresses/\(addressId)"))
        addresses.removeAll { $0.id == addressId }
    }
    
    func setDefaultAddress(_ addressId: String) async throws {
        try await updateAddress(addressId, UpdateAddressRequest(isDefault: true))
    }
    
    // MARK: - Notification Preferences
    
    func loadNotificationPreferences() async {
        // Would be part of user profile
    }
    
    func updateNotificationPreferences(_ preferences: User.NotificationPreferences) async throws {
        let user = try await apiClient.request(
            .patch("/users/me", body: [
                "notification_preferences": try preferences.asDictionary()
            ]),
            responseType: User.self
        )
        self.notificationPreferences = user.profile?.notificationPreferences ?? User.NotificationPreferences()
    }
    
    // MARK: - Account
    
    func deleteAccount() async throws {
        try await apiClient.requestVoid(.delete("/users/me"))
    }
}

struct UpdateAddressRequest: Codable {
    let label: String?
    let recipientName: String?
    let phone: String?
    let addressLine1: String?
    let addressLine2: String?
    let city: String?
    let region: String?
    let postalCode: String?
    let country: String?
    let latitude: Double?
    let longitude: Double?
    let isDefault: Bool?
}