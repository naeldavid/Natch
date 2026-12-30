import XCTest
@testable import Natch

/// View-model tests over a mocked transport: auth, booking creation,
/// booking list, and the honest payment states (503 FEATURE_DISABLED /
/// COMMISSION_NOT_CONFIGURED must surface as "unavailable", never success).
@MainActor
final class ViewModelTests: XCTestCase {
    private var container: ServiceContainer!
    private let keychain = KeychainService(service: "sn.natch.tests.vm", inMemory: true)

    override func setUp() async throws {
        MockURLProtocol.reset()
        keychain.clearTokens()
        keychain.setAccessToken(Fixtures.makeJWT())
        let api = APIClient(
            baseURL: URL(string: "https://api.test.sn/api/v1")!,
            keychain: keychain,
            urlSession: MockURLProtocol.makeSession()
        )
        container = ServiceContainer(api: api)
    }

    override func tearDown() {
        keychain.clearTokens()
        MockURLProtocol.reset()
        container = nil
    }

    // MARK: - Auth

    func testAuthLoginSucceedsAndUpdatesContainer() async {
        MockURLProtocol.handler = { request in
            let body = #"{ "session": { "access_token": "tok", "refresh_token": "ref", "expires_in": 3600 }, "user": \#(Fixtures.userJSON) }"#
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope(body))
        }
        let viewModel = AuthViewModel(container: container)
        viewModel.email = "awa@example.sn"
        viewModel.password = "password123"
        await viewModel.submit()

        XCTAssertNil(viewModel.error)
        XCTAssertEqual(container.currentUser?.email, "awa@example.sn")
        XCTAssertEqual(keychain.getAccessToken(), "tok")
        XCTAssertEqual(keychain.getRefreshToken(), "ref")
    }

    func testAuthValidationBlocksSubmit() async {
        MockURLProtocol.handler = { request in
            XCTFail("No request should be made for invalid input")
            return (MockURLProtocol.response(request), Data())
        }
        let viewModel = AuthViewModel(container: container)
        viewModel.email = "not-an-email"
        viewModel.password = "short"
        await viewModel.submit()

        XCTAssertNotNil(viewModel.fieldErrors["email"])
        XCTAssertNotNil(viewModel.fieldErrors["password"])
        XCTAssertNil(container.currentUser)
    }

    func testAuthLoginFailureSurfacesError() async {
        MockURLProtocol.handler = { request in
            (
                MockURLProtocol.response(request, status: 401),
                Fixtures.errorEnvelope(code: "INVALID_CREDENTIALS", message: "Email ou mot de passe incorrect")
            )
        }
        let viewModel = AuthViewModel(container: container)
        viewModel.email = "awa@example.sn"
        viewModel.password = "wrongpassword"
        await viewModel.submit()

        XCTAssertEqual(viewModel.error?.code, "INVALID_CREDENTIALS")
        XCTAssertNil(container.currentUser)
    }

    // MARK: - Booking flow

    func testBookingFlowLoadsService() async {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"service\": \(Fixtures.serviceDetailJSON) }"))
        }
        let viewModel = BookingFlowViewModel(serviceId: "svc-1", container: container)
        await viewModel.load()

        XCTAssertNil(viewModel.error)
        XCTAssertEqual(viewModel.service?.id, "svc-1")
        // Price estimate math: base 25000 + travel fee 3000.
        XCTAssertEqual(viewModel.travelFee, 3000)
        XCTAssertEqual(viewModel.estimatedTotal, 28000)
    }

    func testBookingFlowCreatesBookingWithIdempotencyKey() async {
        var createBody: [String: Any]?
        var idempotencyKey: String?
        MockURLProtocol.handler = { request in
            if request.httpMethod == "POST" && request.url?.path.hasSuffix("/bookings") == true {
                idempotencyKey = request.value(forHTTPHeaderField: "Idempotency-Key")
                createBody = MockURLProtocol.bodyData(from: request).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"booking\": \(Fixtures.bookingDetailJSON) }"))
            }
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"service\": \(Fixtures.serviceDetailJSON) }"))
        }
        let viewModel = BookingFlowViewModel(serviceId: "svc-1", container: container)
        await viewModel.load()

        // Pick a slot then create.
        let start = Date()
        viewModel.selectedSlot = AvailabilitySlot(
            slotStart: start,
            slotEnd: start.addingTimeInterval(3600)
        )
        viewModel.addressLine1 = "12 Rue Verte"
        viewModel.city = "Dakar"
        await viewModel.createBooking()

        XCTAssertNil(viewModel.error)
        XCTAssertEqual(viewModel.createdBooking?.id, "bk-1")
        XCTAssertEqual(viewModel.step, .done)
        XCTAssertNotNil(idempotencyKey)
        XCTAssertFalse(idempotencyKey!.isEmpty)
        XCTAssertEqual(createBody?["serviceId"] as? String, "svc-1")
    }

    // MARK: - Honest payment states

    func testPaymentWhenFeatureDisabledSurfacesUnavailable() async {
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("payments/intent") == true {
                return (
                    MockURLProtocol.response(request, status: 503),
                    Fixtures.errorEnvelope(code: "FEATURE_DISABLED", message: "Les paiements sont désactivés")
                )
            }
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"booking\": \(Fixtures.bookingDetailJSON) }"))
        }
        let viewModel = BookingDetailViewModel(bookingId: "bk-1", container: container)
        await viewModel.load()
        await viewModel.pay()

        if case .unavailable = viewModel.paymentState {
            // Correct: honest "unavailable", not a simulated success.
        } else {
            XCTFail("Expected .unavailable, got \(viewModel.paymentState)")
        }
    }

    func testPaymentWhenCommissionUnsetSurfacesUnavailable() async {
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("payments/intent") == true {
                return (
                    MockURLProtocol.response(request, status: 503),
                    Fixtures.errorEnvelope(code: "COMMISSION_NOT_CONFIGURED", message: "Commission non configurée")
                )
            }
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"booking\": \(Fixtures.bookingDetailJSON) }"))
        }
        let viewModel = BookingDetailViewModel(bookingId: "bk-1", container: container)
        await viewModel.load()
        await viewModel.pay()

        if case .unavailable(let message) = viewModel.paymentState {
            XCTAssertTrue(message.contains("commissions"))
        } else {
            XCTFail("Expected .unavailable, got \(viewModel.paymentState)")
        }
    }

    func testPaymentSucceedsAfterIntentAndPoll() async {
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("payments/intent") == true {
                let body = #"""
                { "payment_id": "pay-1", "status": "pending", "amount_xof": 28000,
                  "checkout_url": null, "expires_at": null, "provider": "test" }
                """#
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope(body))
            }
            if request.url?.path.contains("payments/pay-1") == true {
                let body = #"""
                { "id": "pay-1", "booking_id": "bk-1", "booking_number": "NCH-2026-0001",
                  "status": "succeeded", "amount_xof": 28000, "commission_amount_xof": 1400,
                  "provider_amount_xof": 26600, "refunded_amount_xof": 0, "payment_url": null,
                  "expires_at": null, "paid_at": "2026-01-26T12:00:00.000Z", "failure_reason": null,
                  "provider": "test", "created_at": "2026-01-26T11:00:00.000Z" }
                """#
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"payment\": \(body) }"))
            }
            if request.url?.path.contains("/bookings/bk-1") == true {
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"booking\": \(Fixtures.bookingDetailJSON) }"))
            }
            return (MockURLProtocol.response(request, status: 404), Data())
        }
        let viewModel = BookingDetailViewModel(bookingId: "bk-1", container: container)
        await viewModel.load()
        await viewModel.pay()

        XCTAssertEqual(viewModel.paymentState, .succeeded)
    }

    // MARK: - Bookings list

    func testBookingsListLoadsAndFilters() async {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request), Fixtures.pageEnvelope("[" + Fixtures.bookingListJSON + "]"))
        }
        let viewModel = BookingsListViewModel(container: container)
        await viewModel.load()

        XCTAssertNil(viewModel.error)
        XCTAssertEqual(viewModel.bookings.count, 1)

        // "active" includes pending; "past" excludes it.
        await viewModel.setFilter(.active)
        XCTAssertEqual(viewModel.bookings.count, 1)
        await viewModel.setFilter(.past)
        XCTAssertEqual(viewModel.bookings.count, 0)
    }

    func testBookingsListSendsRoleParameter() async {
        MockURLProtocol.handler = { request in
            XCTAssertTrue(request.url?.query?.contains("role=customer") == true)
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }
        let viewModel = BookingsListViewModel(container: container)
        await viewModel.load()
        XCTAssertTrue(viewModel.bookings.isEmpty)
    }

    // MARK: - Explore / search

    func testExploreSearchSendsParams() async {
        MockURLProtocol.handler = { request in
            let query = request.url?.query ?? ""
            XCTAssertTrue(query.contains("query=menage"))
            XCTAssertTrue(query.contains("categoryId=cat-1"))
            XCTAssertTrue(query.contains("sort=rating"))
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[" + Fixtures.serviceListItemJSON + "]"))
        }
        let viewModel = ExploreViewModel(container: container)
        viewModel.query = "menage"
        viewModel.categoryId = "cat-1"
        viewModel.sort = .rating
        await viewModel.search()

        XCTAssertEqual(viewModel.results.count, 1)
        XCTAssertTrue(viewModel.hasSearched)
    }

    // MARK: - Notifications

    func testNotificationsLoadAndMarkAllRead() async {
        var markAllReadCalled = false
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("notifications/read-all") == true {
                markAllReadCalled = true
                return (MockURLProtocol.response(request, status: 204), Data())
            }
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[" + Fixtures.notificationJSON + "]"))
        }
        let viewModel = NotificationsViewModel(container: container)
        await viewModel.load()

        XCTAssertEqual(viewModel.notifications.count, 1)
        XCTAssertTrue(viewModel.hasUnread)
        await viewModel.markAllRead()

        XCTAssertTrue(markAllReadCalled)
        XCTAssertFalse(viewModel.hasUnread)
    }

    // MARK: - Earnings / payout

    func testPayoutRequestSendsIdempotencyKey() async {
        MockURLProtocol.handler = { request in
            if request.url?.path.hasSuffix("/payouts") == true && request.httpMethod == "POST" {
                XCTAssertNotNil(request.value(forHTTPHeaderField: "Idempotency-Key"))
                let body = #"{ "payout_id": "po-1", "status": "pending", "amount_xof": 50000, "manual_processing_required": false, "message": "Demande enregistrée" }"#
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope(body))
            }
            if request.url?.path.contains("payouts/earnings") == true {
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope(Fixtures.earningsJSON))
            }
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }
        let viewModel = ProviderEarningsViewModel(container: container)
        await viewModel.load()
        viewModel.payoutAmount = "50000"
        await viewModel.requestPayout()

        XCTAssertNil(viewModel.payoutError)
        XCTAssertEqual(viewModel.payoutResult?.payoutId, "po-1")
    }

    func testPayoutRequestBlockedForInvalidAmount() async {
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("payouts/earnings") == true {
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope(Fixtures.earningsJSON))
            }
            if request.url?.path.hasSuffix("/payouts") == true && request.httpMethod == "POST" {
                XCTFail("No payout request for invalid amount")
            }
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }
        let viewModel = ProviderEarningsViewModel(container: container)
        await viewModel.load()
        viewModel.payoutAmount = "abc"
        await viewModel.requestPayout()
        XCTAssertNil(viewModel.payoutResult)
    }

    // MARK: - Admin

    func testAdminDashboardLoadsOverview() async {
        MockURLProtocol.handler = { request in
            XCTAssertEqual(request.url?.path, "/api/v1/admin/overview")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope(Fixtures.adminOverviewJSON))
        }
        let viewModel = AdminDashboardViewModel(container: container)
        await viewModel.load()

        XCTAssertNil(viewModel.error)
        XCTAssertEqual(viewModel.overview?.users.customers, 12)
        XCTAssertEqual(viewModel.overview?.catalog.pendingReview, 2)
        XCTAssertEqual(viewModel.overview?.financial.pendingPayoutsXof, 50000)
    }

    func testAdminUsersLoadFiltersAndSuspendSendsReason() async throws {
        var suspendBody: [String: Any]?
        MockURLProtocol.handler = { request in
            if request.url?.path == "/api/v1/admin/users/user-9/suspend",
               request.httpMethod == "POST" {
                suspendBody = MockURLProtocol.bodyData(from: request)
                    .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                return (MockURLProtocol.response(request, status: 204), Data())
            }
            let query = request.url?.query ?? ""
            if query.contains("role=customer"), query.contains("query=client") {
                return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[" + Fixtures.adminUserRowJSON + "]"))
            }
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }

        let viewModel = AdminUsersViewModel(container: container)
        viewModel.roleFilter = .customer
        viewModel.searchText = "client"
        await viewModel.load()
        XCTAssertEqual(viewModel.users.count, 1)
        XCTAssertNil(viewModel.error)

        let user = try XCTUnwrap(viewModel.users.first)
        try await viewModel.suspend(user, reason: "Signalements répétés")

        XCTAssertEqual(suspendBody?["reason"] as? String, "Signalements répétés")
    }

    func testAdminServiceModerationSendsDecisionAndNote() async throws {
        var moderateBody: [String: Any]?
        MockURLProtocol.handler = { request in
            if request.url?.path == "/api/v1/admin/services/svc-9/moderate",
               request.httpMethod == "POST" {
                moderateBody = MockURLProtocol.bodyData(from: request)
                    .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                return (MockURLProtocol.response(request, status: 204), Data())
            }
            let query = request.url?.query ?? ""
            if query.contains("status=pending_review") {
                return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[" + Fixtures.adminServiceJSON + "]"))
            }
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }

        let viewModel = AdminServicesModerationViewModel(container: container)
        await viewModel.load()
        let service = try XCTUnwrap(viewModel.services.first)

        try await viewModel.moderate(service, decision: .rejected, note: "Photos manquantes")

        XCTAssertEqual(moderateBody?["decision"] as? String, "rejected")
        XCTAssertEqual(moderateBody?["note"] as? String, "Photos manquantes")
    }
}

