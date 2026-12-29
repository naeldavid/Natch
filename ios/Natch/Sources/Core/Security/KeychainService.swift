import Foundation
import Security

/// Secure storage for tokens and sensitive data
final class KeychainService {
    private let service: String
    private let accessGroup: String? = nil // Set for App Groups if needed

    /// - Parameter service: keychain service name. Tests inject an isolated
    ///   service so they never read or clear production entries.
    init(service: String = "sn.natch.app") {
        self.service = service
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
    
    private func set(_ value: String, forKey key: String) {
        let data = value.data(using: .utf8)!
        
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
        
        // Delete existing
        SecItemDelete(query as CFDictionary)
        
        // Add new
        let status = SecItemAdd(query as CFDictionary, nil)
        if status != errSecSuccess {
            print("Keychain save failed for \(key): \(status)")
        }
    }
    
    private func get(_ key: String) -> String? {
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
        
        guard status == errSecSuccess,
              let data = result as? Data,
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }
        
        return string
    }
    
    private func delete(_ key: String) {
        var query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]
        
        if let accessGroup = accessGroup {
            query[kSecAttrAccessGroup as String] = accessGroup
        }
        
        SecItemDelete(query as CFDictionary)
    }
    
    func clear() {
        clearTokens()
        delete(Keys.appleUserID)
        delete(Keys.deviceToken)
    }
}