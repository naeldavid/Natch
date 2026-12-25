// Design System Barrel File
// Import this to access all design system components

import SwiftUI

// Colors
// Colors.swift is already in the module

// Typography
// Typography.swift is already in the module

// Spacing
// Spacing.swift is already in the module

// Corner Radius
// CornerRadius.swift is already in the module

// Shadows/Elevation
// Shadows.swift is already in the module

// Icons
// Icons.swift is already in the module

// Buttons
// Buttons.swift is already in the module

// Inputs
// Inputs.swift is already in the module

// Cards
// Cards.swift is already in the module

// Empty State
// EmptyState.swift is already in the module

// Skeleton
// Skeleton.swift is already in the module

// Badges
// Badges.swift is already in the module

// Modals
// Modals.swift is already in the module

// Notifications
// Notifications.swift is already in the module

// MARK: - Global Design System Access

/// Central access point for design system
public struct DesignSystem {
    public static let colors = Color.self
    public static let fonts = Font.self
    public static let spacing = Spacing.self
    public static let cornerRadius = CornerRadius.self
    public static let icons = AppIcon.self
    public static let iconSize = IconSize.self
    public static let elevation = Elevation.self
}

extension View {
    /// Apply standard screen padding
    func screenPadding() -> some View {
        self.padding(.horizontal, Spacing.screenPadding)
    }
    
    /// Apply comfortable screen padding
    func comfortableScreenPadding() -> some View {
        self.padding(.horizontal, Spacing.screenPaddingComfortable)
    }
    
    /// Apply card padding
    func cardPadding() -> some View {
        self.padding(Spacing.cardPadding)
    }
    
    /// Apply standard vertical spacing
    func standardVerticalSpacing() -> some View {
        self.padding(.vertical, Spacing.md)
    }
}