import Foundation

/// Typed errors for all backend interactions. Every case carries a French
/// user-facing message; `code` preserves the backend's machine-readable error
/// code so the UI can branch on specific conditions (e.g. payments disabled).
struct APIError: LocalizedError, Equatable {
    let code: String
    let message: String
    let statusCode: Int
    let details: JSONValue?

    var errorDescription: String? { message }
    var recoverySuggestion: String? { nil }

    // MARK: - Specific conditions the UI branches on

    /// The session is missing/expired and could not be refreshed → log out.
    var isUnauthorized: Bool { statusCode == 401 || code == "UNAUTHENTICATED" }
    /// Payments are disabled platform-wide (`payments_enabled = false`).
    var isPaymentsDisabled: Bool { code == "FEATURE_DISABLED" || statusCode == 503 }
    /// The global commission is not configured yet.
    var isCommissionUnset: Bool { code == "COMMISSION_NOT_CONFIGURED" }
    /// A conflict (e.g. slot just taken, double-booking).
    var isConflict: Bool { statusCode == 409 }
    /// Validation failure from Zod.
    var isValidation: Bool { statusCode == 400 || code == "VALIDATION_ERROR" }

    static func network(_ error: Error) -> APIError {
        if let urlError = error as? URLError {
            switch urlError.code {
            case .timedOut:
                return APIError(code: "TIMEOUT", message: "Le serveur met trop de temps à répondre. Réessayez.", statusCode: 408, details: nil)
            case .notConnectedToInternet, .networkConnectionLost:
                return APIError(code: "OFFLINE", message: "Pas de connexion internet. Vérifiez votre réseau.", statusCode: 0, details: nil)
            default:
                break
            }
        }
        return APIError(code: "NETWORK_ERROR", message: "Impossible de joindre le serveur. Vérifiez votre connexion.", statusCode: 0, details: nil)
    }

    static func decoding(_ error: Error) -> APIError {
        #if DEBUG
        print("[APIError] Décodage échoué : \(error)")
        #endif
        return APIError(code: "DECODING_ERROR", message: "Réponse invalide du serveur.", statusCode: -1, details: nil)
    }
}

/// A lightweight JSON value for decoding the backend's `details` field, which
/// may contain arbitrary nested structures (validation errors, etc.).
enum JSONValue: Decodable, Equatable {
    case string(String)
    case number(Double)
    case bool(Bool)
    case null
    case array([JSONValue])
    case object([String: JSONValue])

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if container.decodeNil() {
            self = .null
        } else if let bool = try? container.decode(Bool.self) {
            self = .bool(bool)
        } else if let number = try? container.decode(Double.self) {
            self = .number(number)
        } else if let string = try? container.decode(String.self) {
            self = .string(string)
        } else if let array = try? container.decode([JSONValue].self) {
            self = .array(array)
        } else if let object = try? container.decode([String: JSONValue].self) {
            self = .object(object)
        } else {
            self = .null
        }
    }

    var stringValue: String? {
        if case let .string(value) = self { return value }
        return nil
    }

    /// Extract validation field errors, e.g. `{ errors: [{ field, message }] }`.
    var validationMessages: [String] {
        guard case let .object(root) = self, case let .array(errors)? = root["errors"] else {
            return []
        }
        return errors.compactMap { item in
            guard case let .object(entry) = item else { return nil }
            if case let .string(message)? = entry["message"] { return message }
            return nil
        }
    }
}