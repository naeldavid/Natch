import Foundation

/// Centralized JSON coding for the Natch API.
///
/// Asymmetry is intentional and mirrors the backend contract:
///  - **Decoding** uses `.convertFromSnakeCase` so it transparently handles
///    both the backend's mapped camelCase DTOs (passed through unchanged) and
///    its raw snake_case rows (`address_line_1` → `addressLine1`).
///  - **Encoding** uses the default strategy (camelCase pass-through) because
///    every backend request schema (Zod) uses camelCase field names.
///
/// Dates are parsed leniently: PostgREST emits `timestamptz` as full ISO-8601
/// but `date` columns as `yyyy-MM-dd`, so a single fixed strategy would crash
/// decoding. `FlexibleDate` tries each format in turn.
enum JSONCoding {
    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let raw = try container.decode(String.self)
            guard let date = FlexibleDate.date(from: raw) else {
                throw DecodingError.dataCorrupted(
                    DecodingError.Context(
                        codingPath: decoder.codingPath,
                        debugDescription: "Unrecognized date format: \(raw)"
                    )
                )
            }
            return date
        }
        return decoder
    }()

    static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }()
}

/// Lenient date parsing for the shapes PostgREST/Supabase returns.
enum FlexibleDate {
    private static let isoWithFractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private static let isoPlain: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    static func date(from string: String) -> Date? {
        let trimmed = string.trimmingCharacters(in: .whitespaces)
        if let date = isoWithFractional.date(from: trimmed) { return date }
        if let date = isoPlain.date(from: trimmed) { return date }

        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        for format in ["yyyy-MM-dd", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd HH:mm:ss"] {
            formatter.dateFormat = format
            if let date = formatter.date(from: trimmed) { return date }
        }
        return nil
    }
}

extension Data {
    /// Decode a base64url string (used for JWT segments).
    init?(base64URLString: String) {
        var base64 = base64URLString
            .replacingOccurrences(of: "-", with: "+")
            .replacingOccurrences(of: "_", with: "/")
        let padding = 4 - (base64.count % 4)
        if padding < 4 {
            base64.append(String(repeating: "=", count: padding))
        }
        self.init(base64Encoded: base64)
    }
}