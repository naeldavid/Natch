import SwiftUI

/// Skeleton loading placeholder
struct Skeleton: View {
    let shape: ShapeType
    let width: CGFloat?
    let height: CGFloat
    let cornerRadius: CGFloat
    
    enum ShapeType {
        case rectangle
        case circle
        case roundedRectangle(CGFloat)
    }
    
    init(
        _ shape: ShapeType = .rectangle,
        width: CGFloat? = nil,
        height: CGFloat,
        cornerRadius: CGFloat = CornerRadius.sm
    ) {
        self.shape = shape
        self.width = width
        self.height = height
        self.cornerRadius = cornerRadius
    }
    
    @State private var isAnimating = false
    
    var body: some View {
        skeletonShape
            .fill(Color.surfaceHover)
            .overlay(
                GeometryReader { geometry in
                    Color.white.opacity(0.3)
                        .frame(width: geometry.size.width * 0.3)
                        .offset(x: isAnimating ? geometry.size.width : -geometry.size.width * 0.3)
                        .animation(
                            .linear(duration: 1.0)
                            .repeatForever(autoreverses: false),
                            value: isAnimating
                        )
                }
                .clipped()
            )
            .frame(width: width, height: height)
            .clipShape(clipShape)
            .onAppear {
                isAnimating = true
            }
    }
    
    @ViewBuilder
    private var skeletonShape: some View {
        switch shape {
        case .rectangle:
            Rectangle()
        case .circle:
            Circle()
        case .roundedRectangle(let radius):
            RoundedRectangle(cornerRadius: radius)
        }
    }
    
    private var clipShape: some Shape {
        switch shape {
        case .rectangle:
            return Rectangle()
        case .circle:
            return Circle()
        case .roundedRectangle(let radius):
            return RoundedRectangle(cornerRadius: radius)
        }
    }
}

/// Service card skeleton
struct ServiceCardSkeleton: View {
    var body: some View {
        Card(elevation: .level2) {
            VStack(alignment: .leading, spacing: Spacing.md) {
                // Image
                Skeleton(.roundedRectangle(CornerRadius.sm), height: 120)
                    .cornerRadius(CornerRadius.sm, corners: [.topLeft, .topRight])
                
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    // Category badge
                    Skeleton(width: 80, height: 20, cornerRadius: CornerRadius.full)
                    
                    // Title
                    Skeleton(height: 24)
                    Skeleton(width: .random(in: 100...200), height: 24)
                    
                    // Provider
                    HStack(spacing: Spacing.sm) {
                        Skeleton(.circle, width: 24, height: 24)
                        Skeleton(width: 120, height: 16)
                        Spacer()
                    }
                    
                    // Rating & Price
                    HStack(spacing: Spacing.lg) {
                        HStack(spacing: Spacing.xs) {
                            Skeleton(width: 14, height: 14)
                            Skeleton(width: 40, height: 16)
                            Skeleton(width: 30, height: 16)
                        }
                        Spacer()
                        Skeleton(width: 80, height: 22)
                        Skeleton(width: 60, height: 14)
                    }
                }
            }
        }
    }
}

/// Provider card skeleton
struct ProviderCardSkeleton: View {
    var body: some View {
        Card(elevation: .level1, padding: Spacing.md) {
            HStack(spacing: Spacing.md) {
                Skeleton(.circle, width: 56, height: 56)
                
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Skeleton(width: 150, height: 22)
                    Skeleton(width: 200, height: 16)
                    Skeleton(width: 150, height: 16)
                    
                    HStack(spacing: Spacing.xs) {
                        Skeleton(width: 60, height: 16)
                        Skeleton(width: 60, height: 16)
                        Skeleton(width: 60, height: 16)
                    }
                    
                    HStack(spacing: Spacing.md) {
                        Skeleton(width: 80, height: 16)
                        Skeleton(width: 80, height: 16)
                        Spacer()
                    }
                }
                
                Spacer()
                Skeleton(width: 24, height: 24)
            }
        }
    }
}

/// Booking card skeleton
struct BookingCardSkeleton: View {
    var body: some View {
        Card(elevation: .level1) {
            VStack(spacing: Spacing.md) {
                HStack {
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Skeleton(width: 150, height: 22)
                        Skeleton(width: 120, height: 16)
                    }
                    Spacer()
                    Skeleton(width: 80, height: 24, cornerRadius: CornerRadius.full)
                }
                
                HStack(spacing: Spacing.lg) {
                    Skeleton(width: 120, height: 16)
                    Skeleton(width: 100, height: 16)
                    Spacer()
                }
                
                Skeleton(width: 200, height: 16)
                
                HStack {
                    VStack(alignment: .leading, spacing: 0) {
                        Skeleton(width: 30, height: 12)
                        Skeleton(width: 80, height: 22)
                    }
                    Spacer()
                    Skeleton(width: 80, height: 36, cornerRadius: CornerRadius.sm)
                    Skeleton(width: 80, height: 36, cornerRadius: CornerRadius.sm)
                }
            }
        }
    }
}

/// List skeleton with multiple items
struct ListSkeleton<Item: View>: View {
    let count: Int
    let item: () -> Item
    
    init(count: Int = 5, @ViewBuilder item: @escaping () -> Item) {
        self.count = count
        self.item = item
    }
    
    var body: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                ForEach(0..<count, id: \.self) { _ in
                    item()
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.md)
        }
    }
}

/// Section header skeleton
struct SectionHeaderSkeleton: View {
    var body: some View {
        HStack {
            Skeleton(width: 100, height: 20, cornerRadius: CornerRadius.sm)
            Spacer()
            Skeleton(width: 60, height: 16, cornerRadius: CornerRadius.sm)
        }
        .padding(.horizontal, Spacing.screenPadding)
    }
}