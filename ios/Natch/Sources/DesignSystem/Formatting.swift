import Foundation

// MARK: - Currency (XOF) — single authoritative formatter
//
// XOF has no sub-unit; all amounts are integers. French (Senegal) grouping is
// used. This is the ONLY `formattedXOF` definition in the app.

private let xofGroupingFormatter: NumberFormatter = {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.groupingSeparator = " "
    formatter.maximumFractionDigits = 0
    return formatter
}()

extension Int {
    /// Format an integer XOF amount, e.g. `50000` → `"50 000 FCFA"`.
    func formattedXOF() -> String {
        let grouped = xofGroupingFormatter.string(from: NSNumber(value: self)) ?? "\(self)"
        return "\(grouped) FCFA"
    }
}

extension Double {
    /// Format a Double XOF amount (rounded to whole FCFA).
    func formattedXOF() -> String {
        Int(self.rounded()).formattedXOF()
    }
}

extension Optional where Wrapped == Int {
    func formattedXOFOrDash() -> String {
        map { $0.formattedXOF() } ?? "—"
    }
}

// MARK: - Dates (French locale)

private let dateFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.dateFormat = "d MMMM yyyy"
    return formatter
}()

private let shortDateFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.dateFormat = "d MMM yyyy"
    return formatter
}()

private let timeFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.dateFormat = "HH:mm"
    return formatter
}()

private let dateTimeFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.dateFormat = "d MMM yyyy à HH:mm"
    return formatter
}()

private let weekdayFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "fr_FR")
    formatter.dateFormat = "EEEE d MMMM"
    return formatter
}()

extension Date {
    var nDateString: String { dateFormatter.string(from: self) }
    var nShortDateString: String { shortDateFormatter.string(from: self) }
    var nTimeString: String { timeFormatter.string(from: self) }
    var nDateTimeString: String { dateTimeFormatter.string(from: self) }
    var nWeekdayString: String { weekdayFormatter.string(from: self) }

    /// "Aujourd'hui", "Demain", or a weekday name.
    var nRelativeDayString: String {
        let calendar = Calendar.current
        if calendar.isDateInToday(self) { return "Aujourd'hui" }
        if calendar.isDateInTomorrow(self) { return "Demain" }
        if calendar.isDateInYesterday(self) { return "Hier" }
        return nWeekdayString
    }

    /// A booking slot label, e.g. "lundi 5 janvier · 14:00 – 16:00".
    func nSlotLabel(end: Date) -> String {
        "\(nRelativeDayString) · \(nTimeString) – \(end.nTimeString)"
    }
}

// MARK: - Relative time

extension Date {
    var nRelativeString: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: self, relativeTo: Date())
    }
}

// MARK: - String helpers

extension String {
    /// Normalize a phone input to a simple `+221 XX XXX XXX XXX` display.
    var nFormattedSenegalPhone: String {
        let digits = filter { $0.isNumber }
        guard digits.count >= 9 else { return self }
        let local = digits.hasPrefix("221") ? String(digits.dropFirst(3)) : digits
        guard local.count == 9 else { return self }
        let prefixed = "+221 "
        // Senegal mobile numbers: +221 XX XXX XX XX.
        let part1 = local.prefix(2)
        let part2 = local.dropFirst(2).prefix(3)
        let part3 = local.dropFirst(5).prefix(2)
        let part4 = local.dropFirst(7).prefix(2)
        return "\(prefixed)\(part1) \(part2) \(part3) \(part4)"
    }

    var nTrimmed: String {
        trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var nIsBlank: Bool { nTrimmed.isEmpty }
}