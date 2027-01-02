import XCTest
@testable import Natch

/// Tests the transport core: envelope unwrapping, error normalization,
/// auth header attachment, 401-refresh-retry, idempotency keys, and
/// cursor pagination — all through `MockURLProtocol`.
final class APIClientTests: XCTestCase {
    private var client: APIClient!
    private let keychain = KeychainService(service: "sn.natch.tests", inMemory: true)

    override func setUp() async throws {
        MockURLProtocol.reset()
        keychain.clearTokens()
        // Most tests exercise authenticated endpoints; individual tests replace
        // or clear this session when they target the auth/refresh path.
        keychain.setAccessToken(Fixtures.makeJWT())
        client = APIClient(
            baseURL: URL(string: "https://api.test.sn/api/v1")!,
            keychain: keychain,
            urlSession: MockURLProtocol.makeSession()
        )
    }

    override func tearDown() {
        keychain.clearTokens()
        MockURLProtocol.reset()
        client = nil
    }

    // MARK: - Envelopes

    func testSendUnwrapsDataEnvelope() async throws {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
        }
        let user = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
        XCTAssertEqual(user.user.firstName, "Awa")
    }

    func testSendPageUnwrapsListEnvelopeWithMeta() async throws {
        MockURLProtocol.handler = { request in
            (
                MockURLProtocol.response(request),
                Fixtures.pageEnvelope("[" + Fixtures.bookingListJSON + "]", hasMore: true, cursor: "next-cursor")
            )
        }
        let page = try await client.sendPage(APIRequest("bookings"), as: BookingListItem.self)
        XCTAssertEqual(page.data.count, 1)
        XCTAssertEqual(page.data.first?.bookingNumber, "NCH-2026-0001")
        XCTAssertTrue(page.hasMore)
        XCTAssertEqual(page.nextCursor, "next-cursor")
    }

    func testSendPageWithoutMetaDefaultsNoMore() async throws {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request), Data(("{ \"data\": [\(Fixtures.reviewJSON)] }").utf8))
        }
        let page = try await client.sendPage(APIRequest("reviews"), as: ReviewListItem.self)
        XCTAssertEqual(page.data.count, 1)
        XCTAssertFalse(page.hasMore)
        XCTAssertNil(page.nextCursor)
    }

    func testSendVoidAccepts204() async throws {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request, status: 204), Data())
        }
        try await client.sendVoid(APIRequest("auth/logout", .post))
    }

    // MARK: - Errors

    func testErrorEnvelopeBecomesAPIError() async {
        MockURLProtocol.handler = { request in
            (
                MockURLProtocol.response(request, status: 400),
                Fixtures.errorEnvelope(code: "VALIDATION_ERROR", message: "Champ invalide")
            )
        }
        do {
            _ = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertEqual(error.code, "VALIDATION_ERROR")
            XCTAssertEqual(error.message, "Champ invalide")
            XCTAssertEqual(error.statusCode, 400)
            XCTAssertTrue(error.isValidation)
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
    }

    func testPaymentsDisabled503IsRecognized() async {
        MockURLProtocol.handler = { request in
            (
                MockURLProtocol.response(request, status: 503),
                Fixtures.errorEnvelope(code: "FEATURE_DISABLED", message: "Paiements désactivés")
            )
        }
        do {
            _ = try await client.send(APIRequest("payments/intent", .post), as: PaymentIntentResult.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertTrue(error.isPaymentsDisabled)
            XCTAssertFalse(error.isCommissionUnset)
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
    }

    func testCommissionUnsetIsRecognized() async {
        MockURLProtocol.handler = { request in
            (
                MockURLProtocol.response(request, status: 503),
                Fixtures.errorEnvelope(code: "COMMISSION_NOT_CONFIGURED", message: "Commission non configurée")
            )
        }
        do {
            _ = try await client.send(APIRequest("payments/intent", .post), as: PaymentIntentResult.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertTrue(error.isCommissionUnset)
            XCTAssertTrue(error.isPaymentsDisabled) // 503 also maps to disabled
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
    }

    func testValidationErrorDetailsAreSurfaced() async {
        let body = #"""
        { "error": { "code": "VALIDATION_ERROR", "message": "Validation error",
          "details": { "errors": [ { "field": "email", "message": "Email invalide" } ] } } }
        """#
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request, status: 400), Data(body.utf8))
        }
        do {
            _ = try await client.send(APIRequest("auth/register", .post), as: AuthResult.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertEqual(error.message, "Email invalide")
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
    }

    func testServerError500() async {
        MockURLProtocol.handler = { request in
            (MockURLProtocol.response(request, status: 500), Data())
        }
        do {
            _ = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertEqual(error.code, "SERVER_ERROR")
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
    }

    // MARK: - Auth headers & refresh

    func testAttachesBearerTokenWhenSessionExists() async throws {
        keychain.setAccessToken("existing-token")
        MockURLProtocol.handler = { request in
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer existing-token")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
        }
        _ = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
    }

    func testNoAuthHeaderForPublicEndpoint() async throws {
        keychain.setAccessToken("existing-token")
        MockURLProtocol.handler = { request in
            XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"categories\": [\(Fixtures.categoryJSON)] }"))
        }
        _ = try await client.send(APIRequest("services/categories", requiresAuth: false), as: CategoryListResponse.self)
    }

    func testExpiredTokenTriggersRefreshBeforeRequest() async throws {
        // A JWT whose exp is in the past → client refreshes proactively.
        let expiredJWT = makeJWT(expiry: Date().addingTimeInterval(-3600))
        keychain.setAccessToken(expiredJWT)
        keychain.setRefreshToken("refresh-token-1")

        var refreshCalled = false
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                refreshCalled = true
                let bodyString = MockURLProtocol.bodyData(from: request).flatMap { String(data: $0, encoding: .utf8) } ?? ""
                XCTAssertTrue(bodyString.contains("refresh-token-1"))
                let body = #"{ "data": { "session": { "access_token": "new-jwt-token", "refresh_token": "refresh-token-2", "expires_in": 3600 } } }"#
                return (MockURLProtocol.response(request), Data(body.utf8))
            }
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer new-jwt-token")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
        }

        let user = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
        XCTAssertEqual(user.user.id, "user-1")
        XCTAssertTrue(refreshCalled)
        XCTAssertEqual(keychain.getRefreshToken(), "refresh-token-2")
    }

    func test401RefreshesAndRetriesOnce() async throws {
        keychain.setAccessToken(makeJWT(expiry: Date().addingTimeInterval(3600)))
        keychain.setRefreshToken("refresh-token-1")

        var firstCall = true
        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                let body = #"{ "data": { "session": { "access_token": "refreshed-token", "refresh_token": "refresh-token-2", "expires_in": 3600 } } }"#
                return (MockURLProtocol.response(request), Data(body.utf8))
            }
            if firstCall {
                firstCall = false
                return (
                    MockURLProtocol.response(request, status: 401),
                    Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Token expiré")
                )
            }
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer refreshed-token")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
        }

        let user = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
        XCTAssertEqual(user.user.id, "user-1")
    }

    func test401WithFailedRefreshClearsSessionAndNotifies() async {
        keychain.setAccessToken(makeJWT(expiry: Date().addingTimeInterval(3600)))
        keychain.setRefreshToken("bad-refresh")

        let unauthenticatedNotified = LockedFlag()
        client.onUnauthenticated = { unauthenticatedNotified.set() }

        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                return (
                    MockURLProtocol.response(request, status: 401),
                    Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Refresh invalide")
                )
            }
            return (
                MockURLProtocol.response(request, status: 401),
                Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Token expiré")
            )
        }

        do {
            _ = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
            XCTFail("Expected error")
        } catch let error as APIError {
            XCTAssertTrue(error.isUnauthorized)
        } catch {
            XCTFail("Wrong error type: \(error)")
        }
        XCTAssertTrue(unauthenticatedNotified.value)
        XCTAssertNil(keychain.getAccessToken())
    }

    // MARK: - Concurrent refresh single-flight

    func testConcurrentExpiredTokenRequestsShareSingleRefresh() async throws {
        keychain.setAccessToken(makeJWT(expiry: Date().addingTimeInterval(-3600)))
        keychain.setRefreshToken("refresh-token-1")
        let refreshCalls = LockedCounter()

        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                refreshCalls.increment()
                usleep(150_000)
                let body = #"{ "data": { "session": { "access_token": "new-jwt-token", "refresh_token": "refresh-token-2", "expires_in": 3600 } } }"#
                return (MockURLProtocol.response(request), Data(body.utf8))
            }
            XCTAssertEqual(request.value(forHTTPHeaderField: "Authorization"), "Bearer new-jwt-token")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
        }

        async let first = client.send(APIRequest("auth/me"), as: UserResponse.self)
        async let second = client.send(APIRequest("auth/me"), as: UserResponse.self)
        let (user1, user2) = try await (first, second)

        XCTAssertEqual(user1.user.id, "user-1")
        XCTAssertEqual(user2.user.id, "user-1")
        XCTAssertEqual(refreshCalls.value, 1)
        XCTAssertEqual(keychain.getRefreshToken(), "refresh-token-2")
    }

    func testConcurrent401sShareSingleRefreshAndRetry() async throws {
        // Opaque token so the 401 response (not proactive expiry) drives refresh.
        keychain.setAccessToken("stale-token")
        keychain.setRefreshToken("refresh-token-1")
        let refreshCalls = LockedCounter()

        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                refreshCalls.increment()
                usleep(200_000)
                let body = #"{ "data": { "session": { "access_token": "fresh-token", "refresh_token": "refresh-token-2", "expires_in": 3600 } } }"#
                return (MockURLProtocol.response(request), Data(body.utf8))
            }
            if request.value(forHTTPHeaderField: "Authorization") == "Bearer fresh-token" {
                return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"user\": \(Fixtures.userJSON) }"))
            }
            return (
                MockURLProtocol.response(request, status: 401),
                Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Token expiré")
            )
        }

        async let first = client.send(APIRequest("auth/me"), as: UserResponse.self)
        async let second = client.send(APIRequest("auth/me"), as: UserResponse.self)
        let (user1, user2) = try await (first, second)

        XCTAssertEqual(user1.user.id, "user-1")
        XCTAssertEqual(user2.user.id, "user-1")
        XCTAssertEqual(refreshCalls.value, 1)
        XCTAssertEqual(keychain.getAccessToken(), "fresh-token")
        XCTAssertEqual(keychain.getRefreshToken(), "refresh-token-2")
    }

    func testConcurrent401sShareSingleFailedRefresh() async {
        keychain.setAccessToken("stale-token")
        keychain.setRefreshToken("bad-refresh")
        let refreshCalls = LockedCounter()
        let unauthenticatedNotified = LockedFlag()
        client.onUnauthenticated = { unauthenticatedNotified.set() }

        MockURLProtocol.handler = { request in
            if request.url?.path.contains("auth/refresh") == true {
                refreshCalls.increment()
                usleep(150_000)
                return (
                    MockURLProtocol.response(request, status: 401),
                    Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Refresh invalide")
                )
            }
            return (
                MockURLProtocol.response(request, status: 401),
                Fixtures.errorEnvelope(code: "UNAUTHENTICATED", message: "Token expiré")
            )
        }

        async let first = self.resultOfUnauthorizedCall()
        async let second = self.resultOfUnauthorizedCall()
        let results = await (first, second)

        XCTAssertEqual(results.0, true)
        XCTAssertEqual(results.1, true)
        XCTAssertEqual(refreshCalls.value, 1)
        XCTAssertTrue(unauthenticatedNotified.value)
        XCTAssertNil(keychain.getAccessToken())
        XCTAssertNil(keychain.getRefreshToken())
    }

    private func resultOfUnauthorizedCall() async -> Bool {
        do {
            _ = try await client.send(APIRequest("auth/me"), as: UserResponse.self)
            return false
        } catch let error as APIError {
            return error.isUnauthorized
        } catch {
            return false
        }
    }

    // MARK: - Idempotency

    func testIdempotencyKeyHeaderIsSent() async throws {
        MockURLProtocol.handler = { request in
            XCTAssertEqual(request.value(forHTTPHeaderField: "Idempotency-Key"), "stable-key-1")
            return (MockURLProtocol.response(request), Fixtures.dataEnvelope("{ \"booking\": \(Fixtures.bookingDetailJSON) }"))
        }
        _ = try await client.send(
            APIRequest("bookings", .post, idempotencyKey: "stable-key-1"),
            as: BookingResponse.self
        )
    }

    func testIdempotentFlagGeneratesKey() async throws {
        MockURLProtocol.handler = { request in
            XCTAssertNotNil(request.value(forHTTPHeaderField: "Idempotency-Key"))
            return (MockURLProtocol.response(request, status: 204), Data())
        }
        try await client.sendVoid(APIRequest("users/me/favorites", .post, idempotent: true))
    }

    // MARK: - Query building

    func testQueryItemsAreAttachedAndEmptyFiltered() async throws {
        MockURLProtocol.handler = { request in
            let query = request.url?.query ?? ""
            XCTAssertTrue(query.contains("categoryId=cat-1"))
            XCTAssertTrue(query.contains("sort=price_asc"))
            XCTAssertFalse(query.contains("minPrice")) // nil filtered out
            XCTAssertFalse(query.contains("query=")) // empty string filtered out
            return (MockURLProtocol.response(request), Fixtures.pageEnvelope("[]"))
        }
        let query = [
            URLQueryItem(name: "categoryId", value: "cat-1"),
            URLQueryItem(name: "sort", value: "price_asc"),
            URLQueryItem(name: "minPrice", value: nil),
            URLQueryItem(name: "query", value: ""),
        ]
        _ = try await client.sendPage(
            APIRequest("services", .get, query: query, requiresAuth: false),
            as: ServiceListItem.self
        )
    }

    // MARK: - Helpers

    private func makeJWT(expiry: Date) -> String {
        func segment(_ dict: [String: Any]) -> String {
            let data = try! JSONSerialization.data(withJSONObject: dict)
            return data.base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
        }
        let header = segment(["alg": "HS256", "typ": "JWT"])
        let payload = segment(["exp": Int(expiry.timeIntervalSince1970), "sub": "user-1"])
        return "\(header).\(payload).signature"
    }
}

/// Thread-safe flag for callbacks invoked from `@Sendable` closures in tests.
private final class LockedFlag: @unchecked Sendable {
    private let lock = NSLock()
    private var flag = false

    var value: Bool { lock.withLock { flag } }

    func set() {
        lock.withLock { flag = true }
    }
}

/// Thread-safe counter for concurrent test assertions.
private final class LockedCounter: @unchecked Sendable {
    private let lock = NSLock()
    private var count = 0

    var value: Int { lock.withLock { count } }

    func increment() {
        lock.withLock { count += 1 }
    }
}
