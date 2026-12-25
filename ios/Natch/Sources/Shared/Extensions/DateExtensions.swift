import Foundation

extension Date {
    // MARK: - Formatting
    
    func formatted(
        dateStyle: DateFormatter.Style = .medium,
        timeStyle: DateFormatter.Style = .none,
        locale: Locale = Locale(identifier: "fr_FR")
    ) -> String {
        let formatter = DateFormatter()
        formatter.dateStyle = dateStyle
        formatter.timeStyle = timeStyle
        formatter.locale = locale
        return formatter.string(from: self)
    }
    
    func formatted(_ format: String, locale: Locale = Locale(identifier: "fr_FR")) -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = format
        formatter.locale = locale
        return formatter.string(from: self)
    }
    
    func timeAgo(locale: Locale = Locale(identifier: "fr_FR")) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        formatter.locale = locale
        return formatter.localizedString(for: self, relativeTo: Date())
    }
    
    var startOfDay: Date {
        Calendar.current.startOfDay(for: self)
    }
    
    var endOfDay: Date {
        var components = DateComponents()
        components.day = 1
        components.second = -1
        return Calendar.current.date(byAdding: components, to: startOfDay)!
    }
    
    var isToday: Bool {
        Calendar.current.isDateInToday(self)
    }
    
    var isTomorrow: Bool {
        Calendar.current.isDateInTomorrow(self)
    }
    
    var isYesterday: Bool {
        Calendar.current.isDateInYesterday(self)
    }
    
    var isThisWeek: Bool {
        Calendar.current.isDate(self, equalTo: Date(), toGranularity: .weekOfYear)
    }
    
    var isSameDay: Bool {
        Calendar.current.isDate(self, inSameDayAs: Date())
    }
    
    // MARK: - Time
    
    var hour: Int {
        Calendar.current.component(.hour, from: self)
    }
    
    var minute: Int {
        Calendar.current.component(.minute, from: self)
    }
    
    var timeString: String {
        formatted("HH:mm")
    }
    
    var timeString12h: String {
        formatted("h:mm a")
    }
    
    // MARK: - Date Components
    
    func adding(_ component: Calendar.Component, value: Int) -> Date {
        Calendar.current.date(byAdding: component, value: value, to: self)!
    }
    
    func daysUntil(_ date: Date) -> Int {
        Calendar.current.dateComponents([.day], from: self.startOfDay, to: date.startOfDay).day ?? 0
    }
    
    // MARK: - French Formatting
    
    var frenchDayName: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.dateFormat = "EEEE"
        return formatter.string(from: self).capitalized
    }
    
    var frenchShortDayName: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.dateFormat = "E"
        return formatter.string(from: self).capitalized
    }
    
    var frenchMonthName: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.dateFormat = "MMMM"
        return formatter.string(from: self).capitalized
    }
    
    var frenchShortMonthName: String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.dateFormat = "MMM"
        return formatter.string(from: self).capitalized
    }
    
    var frenchFullDate: String {
        formatted(.full, locale: Locale(identifier: "fr_FR"))
    }
    
    var frenchMediumDate: String {
        formatted(.medium, locale: Locale(identifier: "fr_FR"))
    }
    
    var frenchShortDate: String {
        formatted(.short, locale: Locale(identifier: "fr_FR"))
    }
    
    // MARK: - Booking Formats
    
    var bookingDateDisplay: String {
        if isToday {
            return "Aujourd'hui"
        } else if isTomorrow {
            return "Demain"
        } else if isYesterday {
            return "Hier"
        } else {
            return formatted("EEEE d MMMM", locale: Locale(identifier: "fr_FR")).capitalized
        }
    }
    
    var bookingTimeDisplay: String {
        formatted("HH:mm", locale: Locale(identifier: "fr_FR"))
    }
    
    var bookingDateTimeDisplay: String {
        "\(bookingDateDisplay) à \(bookingTimeDisplay)"
    }
}

// MARK: - Date Range

struct DateRange: Equatable {
    let start: Date
    let end: Date
    
    var containsToday: Bool {
        Date().startOfDay >= start.startOfDay && Date().startOfDay <= end.startOfDay
    }
    
    var numberOfDays: Int {
        Calendar.current.dateComponents([.day], from: start.startOfDay, to: end.startOfDay).day ?? 0
    }
    
    func contains(_ date: Date) -> Bool {
        date.startOfDay >= start.startOfDay && date.startOfDay <= end.startOfDay
    }
}