import Foundation
import Security

/// Secure storage for tokens and sensitive data.
///
/// Uses the system Keychain in production. When the Keychain is unavailable
/// (for example an unsigned CI simulator build without keychain entitlements,
/// which fails with `errSecMissingEntitlement` / -34018) it falls back to a
/// thread-safe in-memory store so the app and its tests keep working for the
/// lifetime of the process. Tests can request the in-memory store explicitly.
final class KeychainService: @unchecked Sendable {
    private let service: String
    private let accessGroup: String? = nil // Set for App Groups if needed
    private let inMemory: Bool
    private let lock = NSLock()
    private var memory: [String: String] = [:]
    private var fellBackToMemory = false

    /// Keychain errors that mean "no usable keychain in this environment"
    /// rather than a genuine programming error.
    private static let unavailableStatuses: Set<OSStatus> = [
        errSecMissingEntitlement,     // -34018 (unsigned simulator build)
        errSecNotAvailable,           // -25291 (no keychain daemon)
        errSecInteractionNotAllowed,  // -25308 (locked / no UI session)
    ]

    /// - Parameters:
    ///   - service: keychain service name. Tests inject an isolated service so
    ///     they never read or clear production entries.
    ///   - inMemory: keep everything in process memory (tests, previews).
    init(service: String = "sn.natch.app", inMemory: Bool = false) {
        self.service = service
        self.inMemory = inMemory
    }

    private enum Keys {
        static let accessToken = "access_token"
        static let refreshToken = "refresh_token"
        static let appleUserID = "apple_user_id"
        static let deviceToken = "device_token"
    }

    // MARK: - Token Management

    func setAccessToken(_ token: String) {
        set(token, forKey: Keys.accessToken)
    }

    func getAccessToken() -> String? {
        get(Keys.accessToken)
    }

    func setRefreshToken(_ token: String) {
        set(token, forKey: Keys.refreshToken)
    }

    func getRefreshToken() -> String? {
        get(Keys.refreshToken)
    }

    func clearTokens() {
        delete(Keys.accessToken)
        delete(Keys.refreshToken)
    }

    // MARK: - Apple Sign In

    func setAppleUserID(_ userID: String) {
        set(userID, forKey: Keys.appleUserID)
    }

    func getAppleUserID() -> String? {
        get(Keys.appleUserID)
    }

    // MARK: - Push Notifications

    func setDeviceToken(_ token: Data) {
        set(token.base64EncodedString(), forKey: Keys.deviceToken)
    }

    func getDeviceToken() -> Data? {
        guard let string = get(Keys.deviceToken) else { return nil }
        return Data(base64Encoded: string)
    }

    // MARK: - Generic Operations

    private func usesMemory() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return inMemory || fellBackToMemory
    }

    private func switchToMemoryFallback(reason status: OSStatus, key: String) {
        lock.lock()
        let already = fellBackToMemory
        fellBackToMemory = true
        lock.unlock()
        if !already {
            print("Keychain unavailable (status \(status)); using in-memory storage for \(key)")
        }
    }

    private func memorySet(_ value: String, forKey key: String) {
        lock.lock()
        memory[key] = value
        lock.unlock()
    }

    private func memoryGet(_ key: String) -> String? {
        lock.lock()
        defer { lock.unlock() }
        return memory[key]
    }

    private func memoryDelete(_ key: String) {
        lock.lock()
        memory.removeValue(forKey: key)
        lock.unlock()
    }

    private func set(_ value: String, forKey key: String) {
        guard let data = value.data(using: .utf8) else { return }

        if usesMemory() {
            memorySet(value, forKey: key)
            return
        }

        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        ]

        if let accessGroup = accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }

        // Delete existing, then add the new value.
        SecItemDelete(query as CFDictionary)
        let status = SecItemAdd(query as CFDictionary, nil)
        if status != errSecSuccess {
            if Self.unavailableStatuses.contains(status) {
                switchToMemoryFallback(reason: status, key: key)
                memorySet(value, forKey: key)
            } else {
                print("Keychain save failed for \(key): \(status)")
            }
        }
    }

    private func get(_ key: String) -> String? {
        if usesMemory() {
            return memoryGet(key)
        }

        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]

        if let accessGroup = accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        if Self.unavailableStatuses.contains(status) {
            switchToMemoryFallback(reason: status, key: key)
            return memoryGet(key)
        }

        guard status == errSecSuccess,
              let data = result as? Data,
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }

        return string
    }

    private func delete(_ key: String) {
        if usesMemory() {
            memoryDelete(key)
            return
        }

        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]

        if let accessGroup = accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }

        let status = SecItemDelete(query as CFDictionary)
        if Self.unavailableStatuses.contains(status) {
            switchToMemoryFallback(reason: status, key: key)
            memoryDelete(key)
        }
    }

    func clear() {
        clearTokens()
        delete(Keys.appleUserID)
        delete(Keys.deviceToken)
    }
}
