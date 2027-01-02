import Foundation

/// HTTP verbs used by the API.
enum HTTPMethod: String {
    case get = "GET"
    case post = "POST"
    case patch = "PATCH"
    case put = "PUT"
    case delete = "DELETE"
}

/// A typed description of one API call. The body is any `Encodable` (encoded
/// to camelCase JSON, matching the backend's Zod request schemas) — never an
/// untyped `[String: Any]`.
struct APIRequest {
    let path: String
    let method: HTTPMethod
    var query: [URLQueryItem]?
    var body: (any Encodable)?
    var requiresAuth: Bool = true
    /// Attach a bearer token when the session has one, without requiring it
    /// and without refreshing/401-retry semantics (public endpoints with
    /// owner-only extensions, such as service detail for drafts).
    var attachAuthIfAvailable: Bool = false
    /// When true, a stable `Idempotency-Key` header is generated/reused.
    var idempotent: Bool = false
    var idempotencyKey: String?

    init(
        _ path: String,
        _ method: HTTPMethod = .get,
        query: [URLQueryItem]? = nil,
        body: (any Encodable)? = nil,
        requiresAuth: Bool = true,
        attachAuthIfAvailable: Bool = false,
        idempotent: Bool = false,
        idempotencyKey: String? = nil
    ) {
        self.path = path
        self.method = method
        self.query = query
        self.body = body
        self.requiresAuth = requiresAuth
        self.attachAuthIfAvailable = attachAuthIfAvailable
        self.idempotent = idempotent
        self.idempotencyKey = idempotencyKey
    }
}

/// Cursor pagination envelope returned by list endpoints.
struct PageMeta: Decodable, Equatable {
    struct Pagination: Decodable, Equatable {
        let cursor: String?
        let hasMore: Bool
        let limit: Int
    }
    let pagination: Pagination?
}

/// A decoded list response: rows + pagination metadata.
struct Page<T>: Equatable where T: Equatable {
    let data: [T]
    let meta: PageMeta?

    var hasMore: Bool { meta?.pagination?.hasMore ?? false }
    var nextCursor: String? { meta?.pagination?.cursor }
}

/// Protocol abstraction over the transport so repositories can be unit-tested
/// with a mock client.
protocol APIClientProtocol: Sendable {
    func send<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type) async throws -> T
    func sendPage<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type) async throws -> Page<T>
    func sendVoid(_ request: APIRequest) async throws
}

/// The Natch backend API client.
///
/// Responsibilities:
///  - base URL + JSON (de)coding with the backend's asymmetric conventions
///  - bearer-token attachment with proactive expiry checks
///  - automatic, single-flight refresh via `POST /auth/refresh` and one retry
///    on a 401
///  - `{ data }` / `{ data, meta }` envelope unwrapping
///  - `{ error: { code, message, details } }` normalization into `APIError`
///  - idempotency keys, timeouts, and cooperative cancellation
final class APIClient: APIClientProtocol, @unchecked Sendable {
    private let baseURL: URL
    private let keychain: KeychainService
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    /// Cached access token (also persisted in the keychain).
    private var accessToken: String?
    /// Single-flight refresh task to avoid parallel refresh storms.
    private var refreshTask: Task<String, Error>?
    /// Identity of the current refresh task so a stale task's deferred
    /// cleanup can never clear a newer refresh task.
    private var refreshTaskID: UUID?
    /// Notifies the app layer that the session is unrecoverable (logout).
    var onUnauthenticated: (@Sendable () -> Void)?

    private let lock = NSLock()

    init(
        baseURL: URL = Config.apiBaseURL,
        keychain: KeychainService = KeychainService(),
        urlSession: URLSession? = nil
    ) {
        self.baseURL = baseURL
        self.keychain = keychain
        self.decoder = JSONCoding.decoder
        self.encoder = JSONCoding.encoder

        let configuration = URLSessionConfiguration.default
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 60
        // Fail fast when offline so the UI can show an actionable error and
        // retry instead of leaving spinners hanging on launch.
        configuration.waitsForConnectivity = false
        self.session = urlSession ?? URLSession(configuration: configuration)

        self.accessToken = keychain.getAccessToken()
    }

    // MARK: - Public API

    /// Perform a request and decode the `{ data: T }` envelope.
    func send<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type) async throws -> T {
        let data = try await execute(request, retryOnUnauthorized: true)
        do {
            return try decoder.decode(Envelope<T>.self, from: data).data
        } catch {
            throw APIError.decoding(error)
        }
    }

    /// Perform a request and decode the `{ data: [T], meta }` list envelope.
    func sendPage<T: Decodable & Sendable>(_ request: APIRequest, as type: T.Type) async throws -> Page<T> {
        let data = try await execute(request, retryOnUnauthorized: true)
        do {
            return try decoder.decode(PageEnvelope<T>.self, from: data).toPage()
        } catch {
            throw APIError.decoding(error)
        }
    }

    /// Perform a request expecting no content (204) or an ignorable body.
    func sendVoid(_ request: APIRequest) async throws {
        _ = try await execute(request, retryOnUnauthorized: true)
    }

    /// Store a fresh session (after login/register/refresh) and remember it.
    func updateSession(accessToken: String, refreshToken: String?) {
        lock.lock()
        self.accessToken = accessToken
        lock.unlock()
        keychain.setAccessToken(accessToken)
        if let refreshToken {
            keychain.setRefreshToken(refreshToken)
        }
    }

    /// Clear the stored session (logout / account deletion).
    func clearSession() {
        lock.lock()
        accessToken = nil
        refreshTask = nil
        refreshTaskID = nil
        lock.unlock()
        keychain.clearTokens()
    }

    var hasSession: Bool {
        lock.lock()
        defer { lock.unlock() }
        return accessToken != nil && !isTokenExpired(accessToken)
    }

    // MARK: - Execution

    private func execute(_ request: APIRequest, retryOnUnauthorized: Bool) async throws -> Data {
        var urlRequest = try buildURLRequest(request)

        if request.requiresAuth {
            let token = try await validAccessToken()
            urlRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        } else if request.attachAuthIfAvailable {
            let token = keychain.getAccessToken()
            if let token, !isTokenExpired(token) {
                urlRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
        }

        let (data, response): (Data, HTTPURLResponse)
        do {
            let (received, urlResponse) = try await session.data(for: urlRequest)
            guard let http = urlResponse as? HTTPURLResponse else {
                throw APIError.network(URLError(.badServerResponse))
            }
            (data, response) = (received, http)
        } catch let error as APIError {
            throw error
        } catch {
            if (error as? URLError)?.code == .cancelled { throw CancellationError() }
            throw APIError.network(error)
        }

        // One retry after a forced refresh on 401.
        if response.statusCode == 401, retryOnUnauthorized, request.requiresAuth {
            if await attemptRefresh() {
                return try await execute(request, retryOnUnauthorized: false)
            }
            clearSession()
            onUnauthenticated?()
            throw APIError(code: "UNAUTHENTICATED", message: "Session expirée. Veuillez vous reconnecter.", statusCode: 401, details: nil)
        }

        try validate(response: response, data: data)
        return data
    }

    private func buildURLRequest(_ request: APIRequest) throws -> URLRequest {
        var components = URLComponents(
            url: baseURL.appendingPathComponent(request.path),
            resolvingAgainstBaseURL: false
        )
        let filteredQuery = request.query?.filter { $0.value != nil && !($0.value?.isEmpty ?? true) }
        if let filteredQuery, !filteredQuery.isEmpty {
            components?.queryItems = filteredQuery
        }
        guard let url = components?.url else {
            throw APIError(code: "BAD_URL", message: "URL invalide", statusCode: -1, details: nil)
        }

        var urlRequest = URLRequest(url: url)
        urlRequest.httpMethod = request.method.rawValue
        urlRequest.setValue("application/json", forHTTPHeaderField: "Accept")

        if let body = request.body {
            urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
            urlRequest.httpBody = try encoder.encode(AnyEncodable(body))
        }

        if request.method != .get {
            let key = request.idempotencyKey
                ?? (request.idempotent ? UUID().uuidString : nil)
            if let key {
                urlRequest.setValue(key, forHTTPHeaderField: "Idempotency-Key")
            }
        }
        return urlRequest
    }

    private func validate(response: HTTPURLResponse, data: Data) throws {
        switch response.statusCode {
        case 200...299:
            return
        case 401, 403, 404, 409, 429, 400, 402, 503:
            throw decodeError(response: response, data: data)
        case 500...599:
            throw APIError(code: "SERVER_ERROR", message: "Erreur serveur. Réessayez plus tard.", statusCode: response.statusCode, details: decodeDetails(data))
        default:
            throw APIError(code: "UNKNOWN", message: "Erreur inattendue (\(response.statusCode)).", statusCode: response.statusCode, details: nil)
        }
    }

    private func decodeError(response: HTTPURLResponse, data: Data) -> APIError {
        struct ErrorEnvelope: Decodable { let error: ErrorBody }
        struct ErrorBody: Decodable {
            let code: String
            let message: String
            let details: JSONValue?
        }

        guard let envelope = try? decoder.decode(ErrorEnvelope.self, from: data) else {
            let fallback: String
            switch response.statusCode {
            case 401: fallback = "Session expirée. Veuillez vous reconnecter."
            case 403: fallback = "Accès non autorisé."
            case 404: fallback = "Ressource introuvable."
            case 409: fallback = "Conflit — la ressource a déjà été modifiée."
            case 429: fallback = "Trop de requêtes. Réessayez dans un instant."
            case 402: fallback = "Paiement refusé."
            case 503: fallback = "Fonctionnalité indisponible."
            default: fallback = "Erreur \(response.statusCode)."
            }
            return APIError(code: "HTTP_\(response.statusCode)", message: fallback, statusCode: response.statusCode, details: nil)
        }

        let body = envelope.error
        // Prefer a human message; surface validation field messages when present.
        var message = body.message
        let fieldMessages = body.details?.validationMessages ?? []
        if !fieldMessages.isEmpty {
            message = fieldMessages.joined(separator: ". ")
        }
        return APIError(code: body.code, message: message, statusCode: response.statusCode, details: body.details)
    }

    private func decodeDetails(_ data: Data) -> JSONValue? {
        struct ErrorEnvelope: Decodable { let error: ErrorBody }
        struct ErrorBody: Decodable { let details: JSONValue? }
        return (try? decoder.decode(ErrorEnvelope.self, from: data))?.error.details
    }

    // MARK: - Token management

    private func validAccessToken() async throws -> String {
        // The keychain is the source of truth: it may have been updated by
        // another client instance or directly (tests, extensions).
        let current = keychain.getAccessToken()

        if let current, !isTokenExpired(current) {
            lock.withLock { accessToken = current }
            return current
        }
        return try await refreshAccessToken()
    }

    /// Force a refresh (used on 401). Returns true when a new token is available.
    private func attemptRefresh() async -> Bool {
        do {
            _ = try await refreshAccessToken()
            return true
        } catch {
            return false
        }
    }

    private func refreshAccessToken() async throws -> String {
        // Coalesce concurrent refreshes. Task lookup and creation happen in
        // one critical section: checking then releasing the lock before
        // storing the task lets two callers both start a refresh.
        let task: Task<String, Error> = lock.withLock {
            if let existing = refreshTask {
                return existing
            }
            let id = UUID()
            let created = Task<String, Error> { [weak self] () async throws -> String in
                guard let self else { throw APIError.network(URLError(.unknown)) }
                defer {
                    self.lock.withLock {
                        if self.refreshTaskID == id {
                            self.refreshTask = nil
                            self.refreshTaskID = nil
                        }
                    }
                }
                guard let refreshToken = self.keychain.getRefreshToken() else {
                    throw APIError(code: "UNAUTHENTICATED", message: "Session expirée.", statusCode: 401, details: nil)
                }

                struct RefreshRequest: Encodable { let refreshToken: String }
                struct RefreshData: Decodable { let session: Session }
                struct Session: Decodable {
                    let accessToken: String
                    let refreshToken: String?
                    let expiresIn: Int?
                }

                // The refresh call must not itself trigger a refresh/retry loop.
                let request = APIRequest(
                    "auth/refresh",
                    .post,
                    body: RefreshRequest(refreshToken: refreshToken),
                    requiresAuth: false
                )
                let data = try await self.executeNoRetry(request)

                let decoded: RefreshData
                do {
                    decoded = try self.decoder.decode(Envelope<RefreshData>.self, from: data).data
                } catch {
                    throw APIError(code: "UNAUTHENTICATED", message: "Session expirée.", statusCode: 401, details: nil)
                }

                self.updateSession(
                    accessToken: decoded.session.accessToken,
                    refreshToken: decoded.session.refreshToken
                )
                return decoded.session.accessToken
            }
            refreshTask = created
            refreshTaskID = id
            return created
        }
        return try await task.value
    }

    /// Execute without the 401-refresh-retry path (used by the refresher).
    private func executeNoRetry(_ request: APIRequest) async throws -> Data {
        var urlRequest = try buildURLRequest(request)
        if request.requiresAuth {
            let token = lock.withLock { accessToken }
            if let token {
                urlRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }
        }
        let (data, response) = try await session.data(for: urlRequest)
        guard let http = response as? HTTPURLResponse else {
            throw APIError.network(URLError(.badServerResponse))
        }
        try validate(response: http, data: data)
        return data
    }

    private func isTokenExpired(_ token: String?) -> Bool {
        guard let token, !token.isEmpty else { return true }
        let segments = token.split(separator: ".")
        // Opaque (non-JWT) tokens carry no inspectable expiry; treat them as
        // valid until the server answers 401 and the refresh path kicks in.
        guard segments.count == 3,
              let payloadData = Data(base64URLString: String(segments[1])),
              let payload = try? JSONSerialization.jsonObject(with: payloadData) as? [String: Any],
              let expiresAt = payload["exp"] as? TimeInterval
        else {
            return false
        }
        // 60s safety buffer.
        return Date().timeIntervalSince1970 >= expiresAt - 60
    }
}

// MARK: - Envelopes

private struct Envelope<T: Decodable>: Decodable {
    let data: T
}

private struct PageEnvelope<T: Decodable>: Decodable {
    let data: [T]
    let meta: PageMeta?

    func toPage() -> Page<T> where T: Equatable {
        Page(data: data, meta: meta)
    }
}

/// Type-erasing wrapper so an `any Encodable` body can be encoded.
private struct AnyEncodable: Encodable {
    private let encode: (Encoder) throws -> Void

    init(_ wrapped: any Encodable) {
        encode = { encoder in
            try wrapped.encode(to: encoder)
        }
    }

    func encode(to encoder: Encoder) throws {
        try encode(encoder)
    }
}

extension NSLock {
    @discardableResult
    func withLock<T>(_ body: () throws -> T) rethrows -> T {
        lock()
        defer { unlock() }
        return try body()
    }
}