import SwiftUI

enum CornerRadius {
    static let none: CGFloat = 0
    static let xs: CGFloat = 4    // radius-sm
    static let sm: CGFloat = 8    // radius-md (buttons, inputs, cards)
    static let md: CGFloat = 12   // radius-lg (large cards, sheets)
    static let lg: CGFloat = 16   // radius-xl (modals, bottom sheets)
    static let xl: CGFloat = 24   // Extra large
    static let full: CGFloat = 9999 // radius-full (pills, avatars)
}

extension View {
    func cornerRadius(_ radius: CGFloat) -> some View {
        self.clipShape(RoundedRectangle(cornerRadius: radius))
    }
    
    func cornerRadius(_ radius: CGFloat, corners: UIRectCorner) -> some View {
        self.clipShape(RoundedCorner(radius: radius, corners: corners))
    }
}

struct RoundedCorner: Shape {
    var radius: CGFloat
    var corners: UIRectCorner
    
    func path(in rect: CGRect) -> Path {
        let path = UIBezierPath(
            roundedRect: rect,
            byRoundingCorners: corners,
            cornerRadii: CGSize(width: radius, height: radius)
        )
        return Path(path.cgPath)
    }
}