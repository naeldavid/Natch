import SwiftUI

/// Spacing system based on 4pt base unit
enum Spacing {
    static let zero: CGFloat = 0
    static let xs: CGFloat = 4    // space-1
    static let sm: CGFloat = 8    // space-2
    static let md: CGFloat = 12   // space-3
    static let lg: CGFloat = 16   // space-4 (standard)
    static let xl: CGFloat = 20   // space-5
    static let xxl: CGFloat = 24  // space-6
    static let xxxl: CGFloat = 32 // space-8
    static let huge: CGFloat = 40 // space-10
    static let massive: CGFloat = 48 // space-12
    static let hero: CGFloat = 64 // space-16
    
    // Screen padding
    static let screenPadding: CGFloat = lg
    static let screenPaddingComfortable: CGFloat = xl
    
    // Card padding
    static let cardPadding: CGFloat = lg
    static let cardPaddingCompact: CGFloat = md
}

extension View {
    func padding(_ spacing: CGFloat) -> some View {
        self.padding(spacing)
    }
    
    func paddingHorizontal(_ spacing: CGFloat) -> some View {
        self.padding(.horizontal, spacing)
    }
    
    func paddingVertical(_ spacing: CGFloat) -> some View {
        self.padding(.vertical, spacing)
    }
    
    func paddingAll(_ spacing: CGFloat) -> some View {
        self.padding(spacing)
    }
}