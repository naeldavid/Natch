import Foundation

extension Int {
    // MARK: - Currency Formatting
    
    func formattedXOF(
        locale: Locale = Locale(identifier: "fr_FR"),
        showSymbol: Bool = true
    ) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = "XOF"
        formatter.locale = locale
        formatter.maximumFractionDigits = 0
        formatter.minimumFractionDigits = 0
        
        if !showSymbol {
            formatter.currencySymbol = ""
        }
        
        return formatter.string(from: NSNumber(value: self)) ?? "\(self) FCFA"
    }
    
    func formattedXOFShort(locale: Locale = Locale(identifier: "fr_FR")) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = locale
        formatter.groupingSeparator = " "
        
        let formatted = formatter.string(from: NSNumber(value: self)) ?? "\(self)"
        return "\(formatted) FCFA"
    }
    
    // MARK: - Number Formatting
    
    func formattedWithSeparator(locale: Locale = Locale(identifier: "fr_FR")) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = locale
        formatter.groupingSeparator = " "
        return formatter.string(from: NSNumber(value: self)) ?? "\(self)"
    }
    
    // MARK: - Human Readable
    
    var abbreviated: String {
        let absValue = abs(self)
        
        switch absValue {
        case 1_000_000_000...:
            return "\(Double(self) / 1_000_000_000, specifier: "%.1f")B"
        case 1_000_000...:
            return "\(Double(self) / 1_000_000, specifier: "%.1f")M"
        case 1_000...:
            return "\(Double(self) / 1_000, specifier: "%.1f")K"
        default:
            return "\(self)"
        }
    }
    
    var ordinalFrench: String {
        if self == 1 {
            return "\(self)er"
        }
        return "\(self)ème"
    }
}

// MARK: - Double Extensions

extension Double {
    func formattedXOF(locale: Locale = Locale(identifier: "fr_FR")) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = "XOF"
        formatter.locale = locale
        formatter.maximumFractionDigits = 0
        return formatter.string(from: NSNumber(value: self)) ?? "\(self) FCFA"
    }
    
    func rounded(to places: Int) -> Double {
        let divisor = pow(10.0, Double(places))
        return (self * divisor).rounded() / divisor
    }
    
    var cleanValue: String {
        if self.truncatingRemainder(dividingBy: 1) == 0 {
            return String(format: "%.0f", self)
        }
        return String(format: "%.2f", self)
    }
}