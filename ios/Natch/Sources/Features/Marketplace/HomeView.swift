import SwiftUI

struct HomeView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var marketplaceService = ServiceContainer.shared.marketplaceService
    @State private var searchText = ""
    @State private var showingSearch = false
    @State private var selectedLocation: LocationDisplay?
    
    struct LocationDisplay {
        let city: String
        let region: String
    }
    
    var body: some View {
        NavigationStack {
            ZStack(alignment: .top) {
                ScrollView {
                    LazyVStack(spacing: Spacing.xxl, pinnedViews: [.sectionHeaders]) {
                        // Search & Location Bar
                        SearchLocationBar(
                            searchText: $searchText,
                            showingSearch: $showingSearch,
                            location: selectedLocation
                        )
                        .padding(.horizontal, Spacing.screenPadding)
                        .padding(.top, Spacing.md)
                        .padding(.bottom, Spacing.lg)
                        
                        // Categories
                        if !marketplaceService.categories.isEmpty {
                            SectionHeader("Catégories") {
                                router.navigateToServiceDetail("", isProvider: false)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            CategoryScrollView(categories: marketplaceService.categories)
                        }
                        
                        // Featured Services
                        if !marketplaceService.featuredServices.isEmpty {
                            SectionHeader("À la une") {
                                router.switchToTab(.explore)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            ServiceHorizontalScrollView(services: marketplaceService.featuredServices)
                        }
                        
                        // Recommended Providers
                        if !marketplaceService.recommendedProviders.isEmpty {
                            SectionHeader("Prestataires recommandés") {
                                router.switchToTab(.explore)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            ProviderHorizontalScrollView(providers: marketplaceService.recommendedProviders)
                        }
                        
                        // Recently Viewed
                        if !marketplaceService.recentlyViewed.isEmpty {
                            SectionHeader("Récemment vus") {
                                router.customerPath.append(AppRouter.CustomerDestination.recentlyViewed)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            ServiceHorizontalScrollView(services: marketplaceService.recentlyViewed)
                        }
                        
                        Spacer(minLength: Spacing.huge)
                    }
                }
                .refreshable {
                    await marketplaceService.loadHomeData()
                }
            }
            .navigationTitle("Natch")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { router.customerPath.append(.notifications) }) {
                        ZStack {
                            Image.system(AppIcon.notifications, size: IconSize.md)
                            if container.notificationService.unreadCount > 0 {
                                Circle()
                                    .fill(Color.error)
                                    .frame(width: 16, height: 16)
                                    .overlay(
                                        Text("\(container.notificationService.unreadCount)")
                                            .font(.system(size: 10, weight: .bold))
                                            .foregroundColor(.white)
                                    )
                                    .offset(x: 8, y: -8)
                            }
                        }
                    }
                }
                
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { router.customerPath.append(.settings) }) {
                        Image.system(AppIcon.settings, size: IconSize.md)
                    }
                }
            }
        }
        .sheet(isPresented: $showingSearch) {
            SearchSheetView(searchText: $searchText)
        }
    }
}

struct SearchLocationBar: View {
    @Binding var searchText: String
    @Binding var showingSearch: Bool
    let location: LocationDisplay?
    @State private var showingLocationPicker = false
    
    var body: some View {
        HStack(spacing: Spacing.md) {
            // Search button
            Button(action: { showingSearch = true }) {
                HStack(spacing: Spacing.sm) {
                    Image.system(AppIcon.search, size: IconSize.md)
                        .foregroundColor(.textTertiary)
                    
                    Text(searchText.isEmpty ? "Rechercher un service..." : searchText)
                        .font(.nBody)
                        .foregroundColor(searchText.isEmpty ? .textTertiary : .textPrimary)
                    
                    Spacer()
                }
                .padding(.horizontal, Spacing.lg)
                .padding(.vertical, Spacing.md)
                .background(Color.surface)
                .cornerRadius(CornerRadius.md)
                .overlay(
                    RoundedRectangle(cornerRadius: CornerRadius.md)
                        .stroke(Color.border, lineWidth: 1)
                )
            }
            .buttonStyle(PlainButtonStyle())
            
            // Location
            Button(action: { showingLocationPicker = true }) {
                HStack(spacing: Spacing.xs) {
                    Image.system(AppIcon.location, size: IconSize.sm)
                        .foregroundColor(.primary)
                    
                    Text(location?.city ?? "Dakar")
                        .font(.nSubheadline)
                        .fontWeight(.medium)
                        .foregroundColor(.textPrimary)
                    
                    Image.system(AppIcon.chevronDown, size: IconSize.xs)
                        .foregroundColor(.textTertiary)
                }
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(Color.primaryLight)
                .cornerRadius(CornerRadius.full)
            }
            .buttonStyle(PlainButtonStyle())
        }
        .sheet(isPresented: $showingLocationPicker) {
            LocationPickerSheet(selectedLocation: .constant(nil))
        }
    }
}

struct SectionHeader: View {
    let title: String
    let action: () -> Void
    
    init(_ title: String, action: @escaping () -> Void = {}) {
        self.title = title
        self.action = action
    }
    
    var body: some View {
        HStack {
            Text(title)
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Spacer()
            
            Button("Voir tout", action: action)
                .tertiaryButton(size: .small)
        }
    }
}

struct CategoryScrollView: View {
    let categories: [Category]
    
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: Spacing.md) {
                ForEach(categories.filter { $0.isActive }) { category in
                    CategoryCard(category: category)
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct CategoryCard: View {
    let category: Category
    @State private var isPressed = false
    
    var body: some View {
        Button(action: {
            // Navigate to category
        }) {
            VStack(spacing: Spacing.sm) {
                ZStack {
                    Circle()
                        .fill(Color.primaryLight)
                        .frame(width: 64, height: 64)
                    
                    Image.system(category.icon, size: IconSize.xl)
                        .foregroundColor(.primary)
                }
                .scaleEffect(isPressed ? 0.95 : 1.0)
                
                Text(category.nameFr)
                    .nCaption1()
                    .fontWeight(.medium)
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
                    .frame(width: 80)
            }
            .buttonStyle(PlainButtonStyle())
            .pressEvents(
                onPress: { isPressed = true },
                onRelease: { isPressed = false }
            )
        }
    }
}

struct ServiceHorizontalScrollView: View {
    let services: [Service]
    
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: Spacing.md) {
                ForEach(services) { service in
                    ServiceCard(service: service.toListItem()) {
                        // Navigate to detail
                    } onFavorite: {
                        // Toggle favorite
                    }
                    .frame(width: 280)
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct ProviderHorizontalScrollView: View {
    let providers: [ProviderSummary]
    
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(spacing: Spacing.md) {
                ForEach(providers) { provider in
                    ProviderCard(provider: ProviderListItem(
                        id: provider.id,
                        businessName: provider.businessName,
                        description: provider.description,
                        avatarUrl: provider.avatarURL,
                        isVerified: provider.isVerified,
                        categories: [], // Would need to fetch
                        rating: provider.averageRating,
                        reviewCount: provider.totalReviews,
                        completedJobs: provider.totalCompletedBookings
                    )) {
                        // Navigate to provider
                    }
                    .frame(width: 280)
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

// MARK: - Press Events Modifier

extension View {
    func pressEvents(onPress: @escaping () -> Void, onRelease: @escaping () -> Void) -> some View {
        self.modifier(PressEventsModifier(onPress: onPress, onRelease: onRelease))
    }
}

struct PressEventsModifier: ViewModifier {
    let onPress: () -> Void
    let onRelease: () -> Void
    
    func body(content: Content) -> some View {
        content
            .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
                if pressing { onPress() } else { onRelease() }
            }, perform: {})
    }
}