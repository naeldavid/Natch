import SwiftUI

extension Color {
    // MARK: - Semantic Colors
    
    /// Primary brand color - Used for primary actions, links, active states
    static let primary = Color("Primary")
    
    /// Primary pressed/hover state
    static let primaryHover = Color("PrimaryHover")
    
    /// Primary light - Used for backgrounds, selected states
    static let primaryLight = Color("PrimaryLight")
    
    /// Secondary actions, muted text
    static let secondary = Color("Secondary")
    
    /// Secondary hover state
    static let secondaryHover = Color("SecondaryHover")
    
    /// Accent - Highlights, warnings, CTAs
    static let accent = Color("Accent")
    
    /// Accent hover state
    static let accentHover = Color("AccentHover")
    
    /// Success states, confirmed
    static let success = Color("Success")
    
    /// Success background
    static let successLight = Color("SuccessLight")
    
    /// Warning states
    static let warning = Color("Warning")
    
    /// Warning background
    static let warningLight = Color("WarningLight")
    
    /// Error, destructive actions
    static let error = Color("Error")
    
    /// Error background
    static let errorLight = Color("ErrorLight")
    
    // MARK: - Surface Colors
    
    /// App background
    static let background = Color("Background")
    
    /// Cards, sheets, modals
    static let surface = Color("Surface")
    
    /// Elevated cards, dropdowns
    static let surfaceElevated = Color("SurfaceElevated")
    
    /// Hover on interactive surfaces
    static let surfaceHover = Color("SurfaceHover")
    
    /// Dividers, input borders
    static let border = Color("Border")
    
    /// Focused inputs, selected borders
    static let borderStrong = Color("BorderStrong")
    
    // MARK: - Text Colors
    
    /// Headings, primary content
    static let textPrimary = Color("TextPrimary")
    
    /// Body text, descriptions
    static let textSecondary = Color("TextSecondary")
    
    /// Placeholders, metadata, disabled
    static let textTertiary = Color("TextTertiary")
    
    /// Text on primary/dark backgrounds
    static let textInverse = Color("TextInverse")
    
    /// Links
    static let textLink = Color("TextLink")
}

// MARK: - Dynamic Color Support

extension Color {
    /// Returns the resolved color for the current color scheme
    /// Returns the resolved color for the current color scheme
    func resolved(in colorScheme: ColorScheme) -> Color {
        switch colorScheme {
        case .dark:
            return self
        case .light:
            return self
        @unknown default:
            return self
        }
    }

    // MARK: - Dynamic Color Support
    static func dynamicColor(for light: Color, dark: Color) -> Color {
        return Color {
            traitCollection in
            traitCollection.userInterfaceStyle == .dark ? dark : light
        }
    }
}