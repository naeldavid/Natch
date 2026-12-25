import Foundation

extension String {
    // MARK: - Validation
    
    var isValidEmail: Bool {
        let emailRegex = #"^[A-Z0-9a-z._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$"#
        return NSPredicate(format: "SELF MATCHES %@", emailRegex).evaluate(with: self)
    }
    
    var isValidSenegalPhone: Bool {
        let phoneRegex = #"^\+221[78][0-9]{8}$"#
        return NSPredicate(format: "SELF MATCHES %@", phoneRegex).evaluate(with: self)
    }
    
    var isValidPassword: Bool {
        // At least 8 characters, 1 uppercase, 1 lowercase, 1 number
        let passwordRegex = #"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$"#
        return NSPredicate(format: "SELF MATCHES %@", passwordRegex).evaluate(with: self)
    }
    
    // MARK: - Formatting
    
    var trimmingWhitespace: String {
        trimmingCharacters(in: .whitespacesAndNewlines)
    }
    
    var capitalizedFirst: String {
        prefix(1).capitalized + dropFirst()
    }
    
    var capitalizedWords: String {
        split(separator: " ").map { $0.capitalized }.joined(separator: " ")
    }
    
    // MARK: - Currency
    
    var formattedXOF: String {
        guard let value = Int(self.replacingOccurrences(of: "[^0-9]", with: "", options: .regularExpression)) else {
            return self
        }
        return value.formattedXOF()
    }
    
    // MARK: - Phone
    
    var formattedSenegalPhone: String {
        let digits = self.replacingOccurrences(of: "[^0-9]", with: "", options: .regularExpression)
        
        if digits.hasPrefix("221") {
            let number = String(digits.dropFirst(3))
            if number.count == 9 {
                return "+221 \(number.prefix(3)) \(number.dropFirst(3).prefix(3)) \(number.suffix(3))"
            }
        } else if digits.count == 9 {
            return "+221 \(digits.prefix(3)) \(digits.dropFirst(3).prefix(3)) \(digits.suffix(3))"
        }
        
        return self
    }
    
    // MARK: - Truncation
    
    func truncated(to length: Int, trailing: String = "…") -> String {
        if count > length {
            return String(prefix(length)) + trailing
        }
        return self
    }
    
    // MARK: - Localization Helpers
    
    var localized: String {
        NSLocalizedString(self, comment: "")
    }
    
    func localized(with arguments: CVarArg...) -> String {
        String(format: NSLocalizedString(self, comment: ""), arguments: arguments)
    }
}

// MARK: - Optional String

extension Optional where Wrapped == String {
    var isNilOrEmpty: Bool {
        self?.trimmingWhitespace.isEmpty ?? true
    }
    
    var orEmpty: String {
        self ?? ""
    }
}