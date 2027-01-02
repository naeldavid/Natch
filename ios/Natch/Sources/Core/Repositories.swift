import Foundation

// MARK: - Query helper

enum Q {
    static func item(_ name: String, _ value: String?) -> URLQueryItem? {
        guard let value, !value.isEmpty else { return nil }
        return URLQueryItem(name: name, value: value)
    }
    static func item(_ name: String, _ value: Int?) -> URLQueryItem? {
        guard let value else { return nil }
        return URLQueryItem(name: name, value: String(value))
    }
    static func all(_ items: [URLQueryItem?]) -> [URLQueryItem]? {
        let filtered = items.compactMap { $0 }
        return filtered.isEmpty ? nil : filtered
    }
}

// MARK: - Auth

struct AuthRepository {
    let api: APIClient

    func register(_ input: RegisterInput) async throws -> AuthResult {
        try await api.send(APIRequest("auth/register", .post, body: input, requiresAuth: false), as: AuthResult.self)
    }

    func login(_ input: LoginInput) async throws -> AuthResult {
        try await api.send(APIRequest("auth/login", .post, body: input, requiresAuth: false), as: AuthResult.self)
    }

    func signInWithApple(_ input: AppleSignInInput) async throws -> AuthResult {
        try await api.send(APIRequest("auth/apple", .post, body: input, requiresAuth: false), as: AuthResult.self)
    }

    func me() async throws -> User {
        try await api.send(APIRequest("auth/me"), as: UserResponse.self).user
    }

    func logout() async {
        try? await api.sendVoid(APIRequest("auth/logout", .post))
        api.clearSession()
    }

    func requestPasswordReset(_ email: String) async throws {
        try await api.sendVoid(APIRequest("auth/password/reset/request", .post, body: PasswordResetRequestInput(email: email), requiresAuth: false))
    }

    func updatePassword(_ newPassword: String) async throws {
        try await api.sendVoid(APIRequest("auth/password/update", .post, body: PasswordUpdateInput(newPassword: newPassword)))
    }

    func resendEmailVerification() async throws {
        try await api.sendVoid(APIRequest("auth/email/resend-verification", .post))
    }
}

// MARK: - Users / profile

struct UserRepository {
    let api: APIClient

    func me() async throws -> User {
        try await api.send(APIRequest("users/me"), as: UserResponse.self).user
    }

    func updateProfile(_ input: UpdateProfileInput) async throws -> User {
        try await api.send(APIRequest("users/me", .patch, body: input), as: UserResponse.self).user
    }

    func deleteAccount() async throws {
        try await api.sendVoid(APIRequest("users/me", .delete))
        api.clearSession()
    }

    // Addresses
    func addresses() async throws -> [Address] {
        try await api.send(APIRequest("users/me/addresses"), as: AddressListResponse.self).addresses
    }

    func createAddress(_ input: AddressInput) async throws -> Address {
        try await api.send(APIRequest("users/me/addresses", .post, body: input), as: AddressResponse.self).address
    }

    func updateAddress(_ id: String, _ input: AddressInput) async throws -> Address {
        try await api.send(APIRequest("users/me/addresses/\(id)", .patch, body: input), as: AddressResponse.self).address
    }

    func deleteAddress(_ id: String) async throws {
        try await api.sendVoid(APIRequest("users/me/addresses/\(id)", .delete))
    }

    // Favorites
    func favorites() async throws -> [Favorite] {
        try await api.send(APIRequest("users/me/favorites"), as: FavoriteListResponse.self).favorites
    }

    func addFavorite(targetType: String, targetId: String) async throws {
        struct Body: Encodable { let targetType: String; let targetId: String }
        try await api.sendVoid(APIRequest("users/me/favorites", .post, body: Body(targetType: targetType, targetId: targetId), idempotent: true))
    }

    func removeFavorite(_ id: String) async throws {
        try await api.sendVoid(APIRequest("users/me/favorites/\(id)", .delete))
    }

    // Recently viewed
    func recordRecentlyViewed(_ serviceId: String) async {
        struct Body: Encodable { let serviceId: String }
        try? await api.sendVoid(APIRequest("users/me/recently-viewed", .post, body: Body(serviceId: serviceId)))
    }

    func recentlyViewed() async throws -> [RecentlyViewed] {
        try await api.send(APIRequest("users/me/recently-viewed"), as: RecentlyViewedListResponse.self).items
    }
}

struct AddressListResponse: Decodable, Sendable { let addresses: [Address] }
struct AddressResponse: Decodable, Sendable { let address: Address }
struct FavoriteListResponse: Decodable, Sendable { let favorites: [Favorite] }
struct RecentlyViewedListResponse: Decodable, Sendable { let items: [RecentlyViewed] }

// MARK: - Catalog

struct CatalogRepository {
    let api: APIClient

    func categories() async throws -> [Category] {
        try await api.send(APIRequest("services/categories", requiresAuth: false), as: CategoryListResponse.self).categories
    }

    func search(_ params: ServiceSearchParams) async throws -> Page<ServiceListItem> {
        let query = Q.all([
            Q.item("query", params.query.isEmpty ? nil : params.query),
            Q.item("categoryId", params.categoryId),
            Q.item("minPrice", params.minPrice),
            Q.item("maxPrice", params.maxPrice),
            Q.item("sort", params.sort.rawValue),
            Q.item("cursor", params.cursor),
            Q.item("limit", params.limit),
        ])
        return try await api.sendPage(APIRequest("services", .get, query: query, requiresAuth: false), as: ServiceListItem.self)
    }

    func featured() async throws -> [ServiceListItem] {
        try await api.send(APIRequest("services/featured", requiresAuth: false), as: ServiceListResponse.self).services
    }

    func popular() async throws -> [ServiceListItem] {
        try await api.send(APIRequest("services/popular", requiresAuth: false), as: ServiceListResponse.self).services
    }

    func serviceDetail(_ id: String) async throws -> ServiceDetail {
        try await api.send(
            APIRequest("services/\(id)", requiresAuth: false, attachAuthIfAvailable: true),
            as: ServiceDetailResponse.self
        ).service
    }

    func slots(serviceId: String, from: String, to: String) async throws -> [AvailabilitySlot] {
        try await api.send(
            APIRequest("services/\(serviceId)/availability", .get, query: Q.all([Q.item("from", from), Q.item("to", to)]), requiresAuth: false),
            as: SlotListResponse.self
        ).slots
    }

    // Provider service management
    func myServices(status: String? = nil) async throws -> [ServiceListItem] {
        try await api.send(APIRequest("services/mine", .get, query: Q.all([Q.item("status", status)])), as: ServiceListResponse.self).services
    }

    func createService(_ input: ServiceInput) async throws -> ServiceDetail {
        try await api.send(APIRequest("services", .post, body: input), as: ServiceDetailResponse.self).service
    }

    func updateService(_ id: String, _ input: ServiceInput) async throws -> ServiceDetail {
        try await api.send(APIRequest("services/\(id)", .patch, body: input), as: ServiceDetailResponse.self).service
    }

    func submitServiceForReview(_ id: String) async throws {
        try await api.sendVoid(APIRequest("services/\(id)/submit-review", .post))
    }

    func deactivateService(_ id: String) async throws {
        try await api.sendVoid(APIRequest("services/\(id)/deactivate", .post))
    }

    func activateService(_ id: String) async throws {
        try await api.sendVoid(APIRequest("services/\(id)/activate", .post))
    }
}

// MARK: - Bookings

struct BookingRepository {
    let api: APIClient

    func create(_ input: CreateBookingInput, idempotencyKey: String) async throws -> Booking {
        try await api.send(
            APIRequest("bookings", .post, body: input, idempotencyKey: idempotencyKey),
            as: BookingResponse.self
        ).booking
    }

    func list(role: BookingListQuery.Role, status: String? = nil, cursor: String? = nil, limit: Int? = nil) async throws -> Page<BookingListItem> {
        let query = Q.all([
            Q.item("role", role.rawValue),
            Q.item("status", status),
            Q.item("cursor", cursor),
            Q.item("limit", limit),
        ])
        return try await api.sendPage(APIRequest("bookings", query: query), as: BookingListItem.self)
    }

    func detail(_ id: String) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)"), as: BookingResponse.self).booking
    }

    func accept(_ id: String) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)/accept", .patch), as: BookingResponse.self).booking
    }

    func reject(_ id: String, reason: String?) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)/reject", .patch, body: RejectBookingInput(reason: reason)), as: BookingResponse.self).booking
    }

    func cancel(_ id: String, reason: String?) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)/cancel", .patch, body: CancelBookingInput(reason: reason)), as: BookingResponse.self).booking
    }

    func start(_ id: String) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)/start", .patch), as: BookingResponse.self).booking
    }

    func complete(_ id: String) async throws -> Booking {
        try await api.send(APIRequest("bookings/\(id)/complete", .patch), as: BookingResponse.self).booking
    }

    func openDispute(_ id: String, _ input: OpenDisputeInput) async throws -> DisputeResult {
        try await api.send(APIRequest("bookings/\(id)/dispute", .post, body: input), as: DisputeResult.self)
    }
}

// MARK: - Payments, payouts, refunds

struct PaymentRepository {
    let api: APIClient

    func createIntent(bookingId: String, method: PaymentMethodKind?, idempotencyKey: String) async throws -> PaymentIntentResult {
        struct Body: Encodable {
            let bookingId: String
            let paymentMethod: PaymentMethodKind?
        }
        return try await api.send(
            APIRequest("payments/intent", .post, body: Body(bookingId: bookingId, paymentMethod: method), idempotencyKey: idempotencyKey),
            as: PaymentIntentResult.self
        )
    }

    func detail(_ paymentId: String) async throws -> PaymentDetail {
        try await api.send(APIRequest("payments/\(paymentId)"), as: PaymentResponse.self).payment
    }

    func sync(_ paymentId: String) async throws -> PaymentSyncResult {
        try await api.send(APIRequest("payments/\(paymentId)/sync", .post), as: PaymentSyncResult.self)
    }

    func requestRefund(_ input: RefundInput) async throws -> RefundResult {
        try await api.send(APIRequest("refunds", .post, body: input, idempotent: true), as: RefundResult.self)
    }

    func publicConfig() async throws -> PublicConfig {
        try await api.send(APIRequest("platform/config", requiresAuth: false), as: PublicConfigResponse.self).config
    }

    // Payouts (provider)
    func earnings() async throws -> ProviderEarnings {
        try await api.send(APIRequest("payouts/earnings"), as: ProviderEarnings.self)
    }

    func payouts(cursor: String? = nil, limit: Int? = nil) async throws -> Page<Payout> {
        let query = Q.all([Q.item("cursor", cursor), Q.item("limit", limit)])
        return try await api.sendPage(APIRequest("payouts", query: query), as: Payout.self)
    }

    func requestPayout(amountXof: Int, idempotencyKey: String) async throws -> PayoutRequestResult {
        try await api.send(
            APIRequest("payouts", .post, body: RequestPayoutInput(amountXof: amountXof), idempotencyKey: idempotencyKey),
            as: PayoutRequestResult.self
        )
    }
}

// MARK: - Provider

struct ProviderRepository {
    let api: APIClient

    func becomeProvider(_ input: BecomeProviderInput) async throws -> ProviderProfile {
        try await api.send(APIRequest("providers", .post, body: input), as: ProviderProfileResponse.self).profile
    }

    func myProfile() async throws -> ProviderProfile {
        try await api.send(APIRequest("providers/me"), as: ProviderProfileResponse.self).profile
    }

    func updateMyProfile(_ input: UpdateProviderProfileInput) async throws -> ProviderProfile {
        try await api.send(APIRequest("providers/me", .patch, body: input), as: ProviderProfileResponse.self).profile
    }

    func publicProfile(_ id: String) async throws -> ProviderPublicProfile {
        try await api.send(APIRequest("providers/\(id)/public", requiresAuth: false), as: ProviderPublicResponse.self).provider
    }

    func dashboard() async throws -> ProviderDashboard {
        try await api.send(APIRequest("providers/me/dashboard"), as: ProviderDashboard.self)
    }

    // Verification
    func verificationDocuments() async throws -> [VerificationDocument] {
        try await api.send(APIRequest("providers/me/verification/documents"), as: VerificationDocumentListResponse.self).documents
    }

    func submitVerificationDocument(_ input: VerificationDocumentInput) async throws -> VerificationDocument {
        try await api.send(APIRequest("providers/me/verification/documents", .post, body: input), as: VerificationDocumentMutationResponse.self).document
    }

    func submitVerification() async throws -> ProviderProfile {
        try await api.send(APIRequest("providers/me/verification/submit", .post), as: ProviderProfileResponse.self).profile
    }

    func verificationHistory() async throws -> [VerificationHistoryEntry] {
        try await api.send(APIRequest("providers/me/verification/history"), as: VerificationHistoryResponse.self).history
    }

    // Payment account
    func paymentAccount() async throws -> ProviderPaymentAccount? {
        try await api.send(APIRequest("providers/me/payment-account"), as: PaymentAccountResponse.self).account
    }

    func submitPaymentAccount(_ input: PaymentAccountInput) async throws -> ProviderPaymentAccount {
        try await api.send(APIRequest("providers/me/payment-account", .post, body: input), as: PaymentAccountMutationResponse.self).account
    }

    // Availability
    func weeklyAvailability() async throws -> [WeeklyAvailability] {
        try await api.send(APIRequest("providers/me/availability/weekly"), as: WeeklyAvailabilityResponse.self).slots
    }

    func addWeeklyAvailability(_ input: WeeklyAvailabilityInput) async throws -> WeeklyAvailability {
        try await api.send(APIRequest("providers/me/availability/weekly", .post, body: input), as: WeeklyAvailabilityMutationResponse.self).slot
    }

    func updateWeeklyAvailability(_ id: String, input: WeeklyAvailabilityInput) async throws -> WeeklyAvailability {
        try await api.send(APIRequest("providers/me/availability/weekly/\(id)", .patch, body: input), as: WeeklyAvailabilityMutationResponse.self).slot
    }

    func deleteWeeklyAvailability(_ id: String) async throws {
        try await api.sendVoid(APIRequest("providers/me/availability/weekly/\(id)", .delete))
    }

    func unavailableDates() async throws -> [UnavailableDate] {
        try await api.send(APIRequest("providers/me/availability/unavailable-dates"), as: UnavailableDateListResponse.self).dates
    }

    func addUnavailableDate(_ input: UnavailableDateInput) async throws -> UnavailableDate {
        try await api.send(APIRequest("providers/me/availability/unavailable-dates", .post, body: input), as: UnavailableDateMutationResponse.self).date
    }

    func deleteUnavailableDate(_ id: String) async throws {
        try await api.sendVoid(APIRequest("providers/me/availability/unavailable-dates/\(id)", .delete))
    }

    func slots(serviceId: String, from: String, to: String) async throws -> [AvailabilitySlot] {
        try await api.send(
            APIRequest("providers/me/availability/slots/\(serviceId)", query: Q.all([Q.item("from", from), Q.item("to", to)])),
            as: SlotListResponse.self
        ).slots
    }
}

struct VerificationDocumentMutationResponse: Decodable, Sendable { let document: VerificationDocument }
struct PaymentAccountMutationResponse: Decodable, Sendable { let account: ProviderPaymentAccount }
struct UnavailableDateMutationResponse: Decodable, Sendable { let date: UnavailableDate }

// MARK: - Admin

/// Admin-only endpoints (`/admin/*`). The backend enforces the admin role on
/// every request; these wrappers never widen access client-side.
struct AdminRepository {
    let api: APIClient

    func overview() async throws -> AdminOverview {
        try await api.send(APIRequest("admin/overview"), as: AdminOverview.self)
    }

    // Users
    func users(
        role: String? = nil,
        status: String? = nil,
        query: String? = nil,
        cursor: String? = nil,
        limit: Int? = nil
    ) async throws -> Page<AdminUserRow> {
        let items = Q.all([
            Q.item("role", role),
            Q.item("status", status),
            Q.item("query", query),
            Q.item("cursor", cursor),
            Q.item("limit", limit),
        ])
        return try await api.sendPage(APIRequest("admin/users", query: items), as: AdminUserRow.self)
    }

    func suspendUser(id: String, reason: String) async throws {
        struct Body: Encodable { let reason: String }
        try await api.sendVoid(APIRequest("admin/users/\(id)/suspend", .post, body: Body(reason: reason)))
    }

    func reactivateUser(id: String) async throws {
        try await api.sendVoid(APIRequest("admin/users/\(id)/reactivate", .post))
    }

    // Service moderation
    func services(
        status: String? = nil,
        cursor: String? = nil,
        limit: Int? = nil
    ) async throws -> Page<AdminModerationService> {
        let items = Q.all([
            Q.item("status", status),
            Q.item("cursor", cursor),
            Q.item("limit", limit),
        ])
        return try await api.sendPage(APIRequest("admin/services", query: items), as: AdminModerationService.self)
    }

    func moderateService(id: String, decision: AdminModerationDecision, note: String?) async throws {
        struct Body: Encodable {
            let decision: String
            let note: String?
        }
        try await api.sendVoid(
            APIRequest("admin/services/\(id)/moderate", .post, body: Body(decision: decision.rawValue, note: note))
        )
    }

    // Provider verification
    func providers(
        status: String? = nil,
        query: String? = nil,
        cursor: String? = nil,
        limit: Int? = nil
    ) async throws -> Page<AdminProviderRow> {
        let items = Q.all([
            Q.item("status", status),
            Q.item("query", query),
            Q.item("cursor", cursor),
            Q.item("limit", limit),
        ])
        return try await api.sendPage(APIRequest("admin/providers", query: items), as: AdminProviderRow.self)
    }

    func decideProviderVerification(
        id: String,
        decision: AdminVerificationDecision,
        reason: String?
    ) async throws {
        struct Body: Encodable {
            let decision: String
            let reason: String?
        }
        try await api.sendVoid(
            APIRequest(
                "admin/providers/\(id)/verification",
                .post,
                body: Body(decision: decision.rawValue, reason: reason)
            )
        )
    }

    // Bookings oversight
    func bookings(
        status: String? = nil,
        query: String? = nil,
        cursor: String? = nil,
        limit: Int? = nil
    ) async throws -> Page<AdminBookingRow> {
        let items = Q.all([
            Q.item("status", status),
            Q.item("query", query),
            Q.item("cursor", cursor),
            Q.item("limit", limit),
        ])
        return try await api.sendPage(APIRequest("admin/bookings", query: items), as: AdminBookingRow.self)
    }
}

// MARK: - Reviews

struct ReviewRepository {
    let api: APIClient

    func list(serviceId: String? = nil, providerId: String? = nil, cursor: String? = nil) async throws -> Page<ReviewListItem> {
        let query = Q.all([
            Q.item("serviceId", serviceId),
            Q.item("providerId", providerId),
            Q.item("cursor", cursor),
        ])
        return try await api.sendPage(APIRequest("reviews", .get, query: query, requiresAuth: false), as: ReviewListItem.self)
    }

    func mine() async throws -> [ReviewListItem] {
        try await api.send(APIRequest("reviews/mine"), as: ReviewListResponse.self).reviews
    }

    func providerReviews() async throws -> [ReviewListItem] {
        try await api.send(APIRequest("reviews/provider"), as: ReviewListResponse.self).reviews
    }

    func create(_ input: CreateReviewInput) async throws -> ReviewListItem {
        try await api.send(APIRequest("reviews", .post, body: input), as: ReviewMutationResponse.self).review
    }

    func respond(_ id: String, response: String) async throws {
        try await api.sendVoid(APIRequest("reviews/\(id)/respond", .patch, body: RespondReviewInput(response: response)))
    }

    func report(_ id: String, _ input: ReportReviewInput) async throws {
        try await api.sendVoid(APIRequest("reviews/\(id)/report", .post, body: input))
    }

    func delete(_ id: String) async throws {
        try await api.sendVoid(APIRequest("reviews/\(id)", .delete))
    }
}

// MARK: - Messaging

struct MessagingRepository {
    let api: APIClient

    func conversations() async throws -> [Conversation] {
        try await api.send(APIRequest("messaging/conversations"), as: ConversationListResponse.self).conversations
    }

    func getOrCreate(otherUserId: String, bookingId: String?) async throws -> ConversationCreateResult {
        try await api.send(
            APIRequest("messaging/conversations", .post, body: CreateConversationInput(otherUserId: otherUserId, bookingId: bookingId)),
            as: ConversationCreateResponse.self
        ).conversation
    }

    func participant(_ conversationId: String) async throws -> ConversationParticipant? {
        try await api.send(APIRequest("messaging/conversations/\(conversationId)/participant"), as: ParticipantResponse.self).participant
    }

    func messages(_ conversationId: String, cursor: String? = nil) async throws -> Page<Message> {
        let query = Q.all([Q.item("cursor", cursor)])
        return try await api.sendPage(APIRequest("messaging/conversations/\(conversationId)/messages", query: query), as: Message.self)
    }

    func send(_ conversationId: String, _ input: SendMessageInput) async throws -> Message {
        try await api.send(APIRequest("messaging/conversations/\(conversationId)/messages", .post, body: input), as: MessageResponse.self).message
    }

    func markRead(_ conversationId: String) async throws {
        try await api.sendVoid(APIRequest("messaging/conversations/\(conversationId)/read", .post))
    }
}

// MARK: - Notifications

struct NotificationRepository {
    let api: APIClient

    func list(cursor: String? = nil, unreadOnly: Bool = false) async throws -> Page<AppNotification> {
        let query = Q.all([Q.item("cursor", cursor), Q.item("unread", unreadOnly ? "true" : nil)])
        return try await api.sendPage(APIRequest("notifications", query: query), as: AppNotification.self)
    }

    func unreadCount() async throws -> Int {
        try await api.send(APIRequest("notifications/unread-count"), as: UnreadCountResponse.self).count
    }

    func markRead(_ id: String) async throws {
        try await api.sendVoid(APIRequest("notifications/\(id)/read", .post))
    }

    func markAllRead() async throws {
        try await api.sendVoid(APIRequest("notifications/read-all", .post))
    }

    func registerPushToken(_ token: String) async throws {
        try await api.sendVoid(APIRequest("notifications/push-token", .post, body: PushTokenInput(token: token, platform: "ios")))
    }
}