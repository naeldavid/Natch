import SwiftUI

/// Shadow/Elevation system using system materials where possible
enum Elevation {
    /// Subtle cards
    static let level1 = Color.black.opacity(0.05)
    
    /// Standard cards
    static let level2 = Color.black.opacity(0.07)
    
    /// Dropdowns, popovers
    static let level3 = Color.black.opacity(0.1)
    
    /// Modals, bottom sheets
    static let level4 = Color.black.opacity(0.15)
}

extension View {
    /// Apply subtle elevation (level 1)
    func elevation1() -> some View {
        self.shadow(color: Elevation.level1, radius: 2, x: 0, y: 1)
    }
    
    /// Apply standard elevation (level 2)
    func elevation2() -> some View {
        self.shadow(color: Elevation.level2, radius: 6, x: 0, y: 4)
    }
    
    /// Apply elevated (level 3)
    func elevation3() -> some View {
        self.shadow(color: Elevation.level3, radius: 15, x: 0, y: 10)
    }
    
    /// Apply high elevation (level 4)
    func elevation4() -> some View {
        self.shadow(color: Elevation.level4, radius: 25, x: 0, y: 20)
    }
    
    /// Use system material background (preferred for iOS)
    func materialBackground(_ material: Material = .regularMaterial) -> some View {
        self.background(material)
    }
    
    /// Use thick material for elevated surfaces
    func thickMaterialBackground() -> some View {
        self.background(.thickMaterial)
    }
}