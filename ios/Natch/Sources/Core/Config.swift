import Foundation

/// App configuration. Values are read from the Info.plist (populated from
/// build settings — see project.yml) with safe production defaults.
///
/// The app talks exclusively to the Natch backend REST API; Supabase Auth is
/// used server-side and surfaced through the backend `/auth/*` endpoints, so
/// no Supabase credentials are embedded in the app.
enum Config {
    /// Base URL of the backend API (includes the `/api/v1` prefix).
    static let apiBaseURLString: String = {
        let raw = Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String ?? ""
        // Guard against an unsubstituted build variable like "$(API_BASE_URL)".
        if raw.isEmpty || raw.hasPrefix("$") {
            return "https://api.natch.sn/api/v1"
        }
        return raw
    }()

    static var apiBaseURL: URL {
        URL(string: apiBaseURLString) ?? URL(string: "https://api.natch.sn/api/v1")!
    }

    /// Public Supabase anon key is *not* required by the app (the backend is
    /// the only client of Supabase). Kept as a hook for future Realtime use.
    static let supabaseURLString: String? = {
        let raw = Bundle.main.object(forInfoDictionaryKey: "SUPABASE_URL") as? String ?? ""
        return raw.isEmpty || raw.hasPrefix("$") ? nil : raw
    }()

    static let enableAppleSignIn: Bool = boolValue("ENABLE_APPLE_SIGN_IN", defaultValue: true)
    static let enablePushNotifications: Bool = boolValue("ENABLE_PUSH_NOTIFICATIONS", defaultValue: true)

    /// Bundle identifier used as the audience for Apple Sign In.
    static var appleClientID: String {
        Bundle.main.bundleIdentifier ?? "sn.natch.ios"
    }

    private static func boolValue(_ key: String, defaultValue: Bool) -> Bool {
        if let value = Bundle.main.object(forInfoDictionaryKey: key) as? Bool {
            return value
        }
        if let value = Bundle.main.object(forInfoDictionaryKey: key) as? String {
            return value.lowercased() == "true" || value == "1"
        }
        return defaultValue
    }
}