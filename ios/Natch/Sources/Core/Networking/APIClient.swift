import Foundation
import Supabase

/// API Client with automatic token management
final class APIClient {
    let baseURL: URL
    private let supabaseClient: SupabaseClient
    private let keychain: KeychainService
    private let session: URLSession
    
    private var currentAccessToken: String?
    private var refreshTask: Task<String, Error>?
    
    init(baseURL: URL, supabaseClient: SupabaseClient, keychain: KeychainService) {
        self.baseURL = baseURL
        self.supabaseClient = supabaseClient
        self.keychain = keychain
        
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60
        config.waitsForConnectivity = true
        self.session = URLSession(configuration: config)
        
        // Load initial token
        self.currentAccessToken = keychain.getAccessToken()
    }
    
    // MARK: - Request Methods
    
    func request<T: Decodable>(
        _ endpoint: Endpoint,
        responseType: T.Type
    ) async throws -> T {
        let (data, response) = try await performRequest(endpoint)
        try validateResponse(response, data: data)
        return try JSONDecoder.apiDecoder.decode(T.self, from: data)
    }
    
    func requestVoid(_ endpoint: Endpoint) async throws {
        let (_, response) = try await performRequest(endpoint)
        try validateResponse(response, data: nil)
    }
    
    func uploadRequest<T: Decodable>(
        _ endpoint: Endpoint,
        files: [UploadFile],
        responseType: T.Type
    ) async throws -> T {
        let (data, response) = try await performUploadRequest(endpoint, files: files)
        try validateResponse(response, data: data)
        return try JSONDecoder.apiDecoder.decode(T.self, from: data)
    }
    
    // MARK: - Private Methods
    
    private func performRequest(_ endpoint: Endpoint) async throws -> (Data, HTTPURLResponse) {
        var request = buildRequest(endpoint)
        
        // Add auth header if needed
        if endpoint.requiresAuth {
            let token = try await getValidAccessToken()
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        
        // Add idempotency key for mutations
        if endpoint.method != "GET" {
            request.setValue(UUID().uuidString, forHTTPHeaderField: "Idempotency-Key")
        }
        
        let (data, response) = try await session.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        
        return (data, httpResponse)
    }
    
    private func performUploadRequest(_ endpoint: Endpoint, files: [UploadFile]) async throws -> (Data, HTTPURLResponse) {
        var request = buildRequest(endpoint)
        
        if endpoint.requiresAuth {
            let token = try await getValidAccessToken()
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        
        let boundary = UUID().uuidString
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        
        var body = Data()
        
        // Add form fields
        if let formData = endpoint.body {
            for (key, value) in formData {
                body.append("--\(boundary)\r\n")
                body.append("Content-Disposition: form-data; name=\"\(key)\"\r\n\r\n")
                body.append("\(value)\r\n")
            }
        }
        
        // Add files
        for file in files {
            body.append("--\(boundary)\r\n")
            body.append("Content-Disposition: form-data; name=\"\(file.fieldName)\"; filename=\"\(file.fileName)\"\r\n")
            body.append("Content-Type: \(file.mimeType)\r\n\r\n")
            body.append(file.data)
            body.append("\r\n")
        }
        
        body.append("--\(boundary)--\r\n")
        request.httpBody = body
        
        let (data, response) = try await session.data(for: request)
        
        guard let httpResponse = response as? HTTPURLResponse else {
            throw APIError.invalidResponse
        }
        
        return (data, httpResponse)
    }
    
    private func buildRequest(_ endpoint: Endpoint) -> URLRequest {
        let url = baseURL.appendingPathComponent(endpoint.path)
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)!
        
        if let queryItems = endpoint.queryItems, !queryItems.isEmpty {
            components.queryItems = queryItems
        }
        
        var request = URLRequest(url: components.url!)
        request.httpMethod = endpoint.method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        
        if let body = endpoint.body, endpoint.method != "GET" && files.isEmpty {
            request.httpBody = try? JSONEncoder.apiEncoder.encode(body)
        }
        
        return request
    }
    
    private func validateResponse(_ response: HTTPURLResponse, data: Data?) throws {
        switch response.statusCode {
        case 200...299:
            return
        case 400:
            throw APIError.validationError(try decodeError(data))
        case 401:
            // Token might be expired, clear it
            keychain.clearTokens()
            currentAccessToken = nil
            throw APIError.unauthorized
        case 403:
            throw APIError.forbidden
        case 404:
            throw APIError.notFound
        case 409:
            throw APIError.conflict(try decodeError(data))
        case 429:
            throw APIError.rateLimited(retryAfter: response.value(forHTTPHeaderField: "Retry-After").flatMap(Int.init))
        case 402:
            throw APIError.paymentFailed(try decodeError(data))
        case 500...599:
            throw APIError.serverError(response.statusCode)
        default:
            throw APIError.unknown(response.statusCode)
        }
    }
    
    private func decodeError(_ data: Data?) -> APIErrorDetail {
        guard let data = data,
              let errorResponse = try? JSONDecoder.apiDecoder.decode(ErrorResponse.self, from: data) else {
            return APIErrorDetail(code: "UNKNOWN", message: "Unknown error", details: nil)
        }
        return errorResponse.error
    }
    
    // MARK: - Token Management
    
    private func getValidAccessToken() async throws -> String {
        if let token = currentAccessToken, !isTokenExpired(token) {
            return token
        }
        
        // Prevent multiple simultaneous refresh attempts
        if let refreshTask = refreshTask {
            return try await refreshTask.value
        }
        
        let task = Task { try await refreshAccessToken() }
        refreshTask = task
        
        do {
            let newToken = try await task.value
            refreshTask = nil
            return newToken
        } catch {
            refreshTask = nil
            throw error
        }
    }
    
    private func refreshAccessToken() async throws -> String {
        guard let refreshToken = keychain.getRefreshToken() else {
            throw APIError.unauthorized
        }
        
        // Use Supabase to refresh session
        let session = try await supabaseClient.auth.refreshSession(refreshToken: refreshToken)
        
        let newAccessToken = session.accessToken
        let newRefreshToken = session.refreshToken
        
        keychain.setAccessToken(newAccessToken)
        keychain.setRefreshToken(newRefreshToken)
        currentAccessToken = newAccessToken
        
        return newAccessToken
    }
    
    private func isTokenExpired(_ token: String) -> Bool {
        // Decode JWT to check expiration
        let segments = token.split(separator: ".")
        guard segments.count == 3,
              let payloadData = Data(base64URLEncoded: String(segments[1])),
              let payload = try? JSONSerialization.jsonObject(with: payloadData) as? [String: Any],
              let exp = payload["exp"] as? TimeInterval else {
            return true
        }
        
        return Date().timeIntervalSince1970 >= exp - 60 // 60s buffer
    }
}

// MARK: - Endpoint Definition

struct Endpoint {
    let path: String
    let method: String
    let queryItems: [URLQueryItem]?
    let body: [String: Any]?
    let requiresAuth: Bool
    var files: [UploadFile] = []
    
    init(
        path: String,
        method: String = "GET",
        queryItems: [URLQueryItem]? = nil,
        body: [String: Any]? = nil,
        requiresAuth: Bool = true
    ) {
        self.path = path
        self.method = method
        self.queryItems = queryItems
        self.body = body
        self.requiresAuth = requiresAuth
    }
    
    static func get(_ path: String, query: [URLQueryItem]? = nil, auth: Bool = true) -> Endpoint {
        Endpoint(path: path, method: "GET", queryItems: query, requiresAuth: auth)
    }
    
    static func post(_ path: String, body: [String: Any]? = nil, auth: Bool = true) -> Endpoint {
        Endpoint(path: path, method: "POST", body: body, requiresAuth: auth)
    }
    
    static func patch(_ path: String, body: [String: Any]? = nil, auth: Bool = true) -> Endpoint {
        Endpoint(path: path, method: "PATCH", body: body, requiresAuth: auth)
    }
    
    static func delete(_ path: String, auth: Bool = true) -> Endpoint {
        Endpoint(path: path, method: "DELETE", requiresAuth: auth)
    }
}

struct UploadFile {
    let fieldName: String
    let fileName: String
    let mimeType: String
    let data: Data
}

struct ErrorResponse: Decodable {
    let error: APIErrorDetail
}

struct APIErrorDetail: Decodable {
    let code: String
    let message: String
    let details: [String: Any]?
    
    enum CodingKeys: String, CodingKey {
        case code, message, details
    }
    
    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        code = try container.decode(String.self, forKey: .code)
        message = try container.decode(String.self, forKey: .message)
        details = try container.decodeIfPresent([String: Any].self, forKey: .details)
    }
}

enum APIError: LocalizedError {
    case invalidResponse
    case unauthorized
    case forbidden
    case notFound
    case conflict(APIErrorDetail)
    case rateLimited(retryAfter: Int?)
    case paymentFailed(APIErrorDetail)
    case serverError(Int)
    case unknown(Int)
    case validationError(APIErrorDetail)
    case decodingError(Error)
    case networkError(Error)
    
    var errorDescription: String? {
        switch self {
        case .invalidResponse: return "Réponse invalide du serveur"
        case .unauthorized: return "Session expirée, veuillez vous reconnecter"
        case .forbidden: return "Accès non autorisé"
        case .notFound: return "Ressource non trouvée"
        case .conflict(let detail): return detail.message
        case .rateLimited(let retry): return "Trop de requêtes, réessayez dans \(retry ?? 60) secondes"
        case .paymentFailed(let detail): return "Paiement échoué: \(detail.message)"
        case .serverError(let code): return "Erreur serveur (\(code))"
        case .unknown(let code): return "Erreur inconnue (\(code))"
        case .validationError(let detail): return detail.message
        case .decodingError(let error): return "Erreur de décodage: \(error.localizedDescription)"
        case .networkError(let error): return "Erreur réseau: \(error.localizedDescription)"
        }
    }
}

// MARK: - JSON Coders

extension JSONDecoder {
    static let apiDecoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }()
}

extension JSONEncoder {
    static let apiEncoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()
}

// MARK: - Base64URL Helper

extension Data {
    init?(base64URLEncoded: String) {
        var base64 = base64URLEncoded
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        
        let padding = 4 - base64.count % 4
        if padding != 4 {
            base64 += String(repeating: "=", count: padding)
        }
        
        self.init(base64Encoded: base64)
    }
}

extension Data {
    mutating func append(_ string: String) {
        if let data = string.data(using: .utf8) {
            append(data)
        }
    }
}