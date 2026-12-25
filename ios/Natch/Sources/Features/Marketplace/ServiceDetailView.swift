import SwiftUI

struct ServiceDetailView: View {
    let serviceId: String
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @State private var service: Service?
    @State private var isLoading = true
    @State private var errorMessage: String?
    @State private var selectedImages: [URL] = []
    @State private var showingImageViewer = false
    @State private var selectedImageIndex = 0
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if isLoading {
                    ServiceDetailSkeleton()
                } else if let error = errorMessage {
                    EmptyState.error(message: error) {
                        Task { await loadService() }
                    }
                } else if let service = service {
                    ScrollView {
                        LazyVStack(spacing: 0) {
                            // Image Gallery
                            ImageGalleryView(
                                images: service.images?.compactMap { $0.url } ?? [],
                                primaryImage: service.primaryImageURL
                            ) { index in
                                selectedImageIndex = index
                                selectedImages = service.images?.compactMap { $0.url } ?? []
                                if !selectedImages.isEmpty {
                                    showingImageViewer = true
                                }
                            }
                            
                            // Content
                            VStack(alignment: .leading, spacing: Spacing.xl) {
                                // Header
                                ServiceHeaderView(service: service)
                                
                                // Description
                                ServiceDescriptionView(service: service)
                                
                                // Pricing & Options
                                ServicePricingView(service: service)
                                
                                // Provider
                                ProviderSectionView(
                                    provider: service.provider!,
                                    onTap: { router.navigateToServiceDetail("", isProvider: true) }
                                )
                                
                                // Location & Availability
                                LocationAvailabilityView(service: service)
                                
                                // Reviews
                                if let reviews = service.reviewsSummary {
                                    ReviewsSectionView(summary: reviews)
                                }
                                
                                // Booking Button
                                BookingButtonView(service: service) {
                                    router.navigateToBookingFlow(service)
                                }
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            .padding(.bottom, Spacing.huge)
                        }
                    }
                }
            }
            .navigationTitle("Service")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Menu {
                        Button(action: {
                            Task {
                                if service?.isFavorite == true {
                                    try? await container.marketplaceService.removeFavoriteService(serviceId)
                                } else {
                                    try? await container.marketplaceService.addFavoriteService(serviceId)
                                }
                            }
                        }) {
                            Label(
                                service?.isFavorite == true ? "Retirer des favoris" : "Ajouter aux favoris",
                                systemImage: service?.isFavorite == true ? "heart.slash" : "heart"
                            )
                        }
                        
                        Button(role: .destructive, action: {
                            router.presentedSheet = .report("service", serviceId)
                        }) {
                            Label("Signaler", systemImage: "flag")
                        }
                    } label: {
                        Image.system(AppIcon.ellipsis, size: IconSize.md)
                    }
                }
            }
        }
        .task {
            await loadService()
        }
        .refreshable {
            await loadService()
        }
        .errorAlert($errorMessage) {
            Task { await loadService() }
        }
        .sheet(isPresented: $showingImageViewer) {
            ImageViewerView(urls: selectedImages, initialIndex: selectedImageIndex)
        }
    }
    
    private func loadService() async {
        isLoading = true
        errorMessage = nil
        
        do {
            service = try await container.marketplaceService.getServiceDetail(serviceId)
            
            // Add to recently viewed
            if let service = service {
                container.marketplaceService.addRecentlyViewed(service)
            }
        } catch {
            errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
}

struct ServiceDetailSkeleton: View {
    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                Skeleton(height: 300)
                
                VStack(alignment: .leading, spacing: Spacing.xl) {
                    ServiceHeaderSkeleton()
                    ServiceDescriptionSkeleton()
                    ServicePricingSkeleton()
                    ProviderSectionSkeleton()
                    LocationAvailabilitySkeleton()
                    ReviewsSectionSkeleton()
                }
                .padding(.horizontal, Spacing.screenPadding)
                .padding(.bottom, Spacing.huge)
            }
        }
    }
}

struct ImageGalleryView: View {
    let images: [URL]
    let primaryImage: URL?
    let onTap: (Int) -> Void
    
    var displayImages: [URL] {
        var result = images
        if let primary = primaryImage, !result.contains(primary) {
            result.insert(primary, at: 0)
        }
        return result.isEmpty ? [URL(string: "https://via.placeholder.com/400x300")!] : result
    }
    
    var body: some View {
        GeometryReader { geometry in
            TabView(selection: .constant(0)) {
                ForEach(displayImages.indices, id: \.self) { index in
                    AsyncImage(url: displayImages[index]) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        case .failure:
                            Rectangle().fill(Color.border)
                        case .empty:
                            Rectangle()
                                .fill(Color.border)
                                .overlay(ProgressView())
                        @unknown default:
                            Rectangle().fill(Color.border)
                        }
                    }
                    .frame(width: geometry.size.width, height: geometry.size.height * 0.5)
                    .clipped()
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .automatic))
            .frame(height: geometry.size.height * 0.5)
            .onTapGesture { index in
                onTap(index)
            }
        }
    }
}

struct ServiceHeaderView: View {
    let service: Service
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            // Category & Verification
            HStack(spacing: Spacing.sm) {
                Text(service.category?.nameFr ?? "")
                    .font(.nCaption1)
                    .foregroundColor(.primary)
                    .padding(.horizontal, Spacing.sm)
                    .padding(.vertical, Spacing.xs)
                    .background(Color.primaryLight)
                    .cornerRadius(CornerRadius.full)
                
                if service.provider?.isVerified == true {
                    Label("Vérifié", systemImage: AppIcon.verified)
                        .font(.nCaption1)
                        .foregroundColor(.success)
                }
                
                Spacer()
                
                if service.isFeatured {
                    Label("À la une", systemImage: AppIcon.featured)
                        .font(.nCaption1)
                        .foregroundColor(.primary)
                }
            }
            
            // Title
            Text(service.titleFr)
                .nTitle2()
                .foregroundColor(.textPrimary)
            
            // Provider
            if let provider = service.provider {
                HStack(spacing: Spacing.sm) {
                    AsyncImage(url: provider.avatarURL) { phase in
                        if case .success(let image) = phase {
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        } else {
                            Circle().fill(Color.border)
                        }
                    }
                    .frame(width: 32, height: 32)
                    .clipShape(Circle())
                    
                    Text(provider.businessName)
                        .font(.nSubheadline)
                        .foregroundColor(.textSecondary)
                    
                    Spacer()
                    
                    // Rating
                    HStack(spacing: Spacing.xs) {
                        Image.system(AppIcon.starFill, size: IconSize.sm)
                            .foregroundColor(.accent)
                        Text(String(format: "%.1f", provider.averageRating))
                            .font(.nSubheadline)
                            .foregroundColor(.textSecondary)
                        Text("(\(provider.totalReviews))")
                            .font(.nCaption1)
                            .foregroundColor(.textTertiary)
                    }
                }
            }
        }
    }
}

struct ServiceDescriptionView: View {
    let service: Service
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Description")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Text(service.descriptionFr)
                .nBody()
                .foregroundColor(.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct ServicePricingView: View {
    let service: Service
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Tarifs")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            VStack(spacing: Spacing.md) {
                // Main price
                HStack {
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text(service.pricingModel.displayName)
                            .nCaption1()
                            .foregroundColor(.textTertiary)
                        
                        HStack(alignment: .firstTextBaseline, spacing: Spacing.sm) {
                            Text(service.formattedBasePrice)
                                .nTitle2()
                                .foregroundColor(.textPrimary)
                            
                            if let unit = service.priceUnit {
                                Text(unit)
                                    .nSubheadline()
                                    .foregroundColor(.textTertiary)
                            }
                        }
                    }
                    
                    Spacer()
                    
                    // Hourly rate if applicable
                    if service.pricingModel == .hourly, let hourly = service.formattedHourlyRate {
                        Text("ou \(hourly)/heure")
                            .nFootnote()
                            .foregroundColor(.textSecondary)
                    }
                }
                
                // Options
                if let options = service.options, !options.isEmpty {
                    Divider()
                    
                    Text("Options disponibles")
                        .nSubheadline()
                        .foregroundColor(.textSecondary)
                    
                    ForEach(options) { option in
                        HStack {
                            VStack(alignment: .leading, spacing: Spacing.xs) {
                                Text(option.nameFr)
                                    .nSubheadline()
                                    .foregroundColor(.textPrimary)
                                
                                if let desc = option.descriptionFr {
                                    Text(desc)
                                        .nCaption1()
                                        .foregroundColor(.textTertiary)
                                }
                            }
                            
                            Spacer()
                            
                            if option.additionalPriceXof > 0 {
                                Text("+ \(option.formattedAdditionalPrice)")
                                    .nSubheadline()
                                    .fontWeight(.semibold)
                                    .foregroundColor(.textPrimary)
                            } else {
                                Text("Inclus")
                                    .nSubheadline()
                                    .foregroundColor(.success)
                            }
                            
                            if option.isRequired {
                                Text("Requis")
                                    .nCaption2()
                                    .foregroundColor(.error)
                                    .padding(.horizontal, Spacing.sm)
                                    .padding(.vertical, Spacing.xs)
                                    .background(Color.errorLight)
                                    .cornerRadius(CornerRadius.full)
                            }
                        }
                    }
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
        }
    }
}

struct ProviderSectionView: View {
    let provider: ProviderSummary
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: Spacing.md) {
                Text("Prestataire")
                    .nTitle3()
                    .foregroundColor(.textPrimary)
                
                HStack(spacing: Spacing.md) {
                    AsyncImage(url: provider.avatarURL) { phase in
                        if case .success(let image) = phase {
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        } else {
                            Circle().fill(Color.border)
                        }
                    }
                    .frame(width: 56, height: 56)
                    .clipShape(Circle())
                    .overlay {
                        if provider.isVerified {
                            Image.system(AppIcon.verified, size: IconSize.lg)
                                .foregroundColor(.success)
                                .background(Circle().fill(Color.surface).frame(width: 28, height: 28))
                                .offset(x: 20, y: 20)
                        }
                    }
                    
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text(provider.businessName)
                            .nHeadline()
                            .foregroundColor(.textPrimary)
                        
                        if let description = provider.description {
                            Text(description)
                                .nSubheadline()
                                .foregroundColor(.textSecondary)
                                .lineLimit(2)
                        }
                        
                        HStack(spacing: Spacing.md) {
                            HStack(spacing: Spacing.xs) {
                                Image.system(AppIcon.starFill, size: IconSize.sm)
                                    .foregroundColor(.accent)
                                Text(String(format: "%.1f", provider.averageRating))
                                    .nSubheadline()
                                    .foregroundColor(.textSecondary)
                            }
                            
                            Text("\(provider.totalCompletedBookings) prestations")
                                .nCaption1()
                                .foregroundColor(.textTertiary)
                        }
                    }
                    
                    Spacer()
                    
                    Image.system(AppIcon.chevronRight, size: IconSize.md)
                        .foregroundColor(.textTertiary)
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
        }
    }
}

struct LocationAvailabilityView: View {
    let service: Service
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Localisation & Disponibilité")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            // Location
            if let location = service.locations?.first {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    HStack {
                        Image.system(AppIcon.location, size: IconSize.sm)
                            .foregroundColor(.textTertiary)
                        Text(location.city ?? "Dakar")
                            .nSubheadline()
                            .foregroundColor(.textSecondary)
                    }
                    
                    if location.locationType == .providerTravels {
                        Label(
                            "Déplacement inclus \(location.formattedTravelFee)",
                            systemImage: "car.fill"
                        )
                        .font(.nFootnote)
                        .foregroundColor(.textSecondary)
                    }
                }
                .padding(Spacing.md)
                .background(Color.surface)
                .cornerRadius(CornerRadius.md)
            }
            
            // Availability
            if let availability = service.availability {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("Disponibilité cette semaine")
                        .nSubheadline()
                        .foregroundColor(.textSecondary)
                    
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: Spacing.sm) {
                            ForEach(availability.weeklySchedule.filter { $0.isActive }) { slot in
                                VStack(spacing: Spacing.xs) {
                                    Text(slot.dayName.prefix(3))
                                        .nCaption1()
                                        .foregroundColor(.textSecondary)
                                    
                                    Text(slot.timeRange)
                                        .nCaption1()
                                        .fontWeight(.medium)
                                        .foregroundColor(.textPrimary)
                                }
                                .padding(.horizontal, Spacing.md)
                                .padding(.vertical, Spacing.sm)
                                .background(Color.primaryLight)
                                .cornerRadius(CornerRadius.md)
                            }
                        }
                    }
                }
                .padding(Spacing.md)
                .background(Color.surface)
                .cornerRadius(CornerRadius.md)
            }
        }
    }
}

struct ReviewsSectionView: View {
    let summary: ReviewsSummary
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            HStack {
                Text("Avis (\(summary.total))")
                    .nTitle3()
                    .foregroundColor(.textPrimary)
                
                Spacer()
                
                Text("Voir tous")
                    .nFootnote()
                    .foregroundColor(.primary)
            }
            
            // Rating summary
            HStack(spacing: Spacing.lg) {
                VStack(spacing: Spacing.xs) {
                    Text(String(format: "%.1f", summary.averageRating))
                        .font(.system(size: 48, weight: .bold))
                        .foregroundColor(.textPrimary)
                    
                    HStack(spacing: 2) {
                        ForEach(0..<5) { index in
                            Image.system(
                                index < Int(summary.averageRating.rounded()) ? AppIcon.starFill : AppIcon.star,
                                size: IconSize.sm
                            )
                            .foregroundColor(.accent)
                        }
                    }
                }
                
                // Distribution bars
                VStack(spacing: Spacing.xs) {
                    RatingBar(label: "5", count: summary.distribution.five, total: summary.total, color: .success)
                    RatingBar(label: "4", count: summary.distribution.four, total: summary.total, color: .accent)
                    RatingBar(label: "3", count: summary.distribution.three, total: summary.total, color: .warning)
                    RatingBar(label: "2", count: summary.distribution.two, total: summary.total, color: .error)
                    RatingBar(label: "1", count: summary.distribution.one, total: summary.total, color: .error)
                }
            }
        }
    }
}

struct RatingBar: View {
    let label: String
    let count: Int
    let total: Int
    let color: Color
    
    var percentage: Double {
        guard total > 0 else { return 0 }
        return Double(count) / Double(total)
    }
    
    var body: some View {
        HStack(spacing: Spacing.sm) {
            Text(label)
                .nCaption2()
                .foregroundColor(.textTertiary)
                .frame(width: 20, alignment: .trailing)
            
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Rectangle()
                        .fill(Color.border)
                    
                    Rectangle()
                        .fill(color)
                        .frame(width: geometry.size.width * percentage)
                }
                .frame(height: 8)
                .cornerRadius(4)
            }
            .frame(height: 8)
            
            Text("\(count)")
                .nCaption2()
                .foregroundColor(.textTertiary)
                .frame(width: 30, alignment: .trailing)
        }
        .frame(height: 16)
    }
}

struct BookingButtonView: View {
    let service: Service
    let action: () -> Void
    @State private var isLoading = false
    
    var body: some View {
        Button(action: {
            if !isLoading {
                action()
            }
        }) {
            HStack {
                if isLoading {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: .textInverse))
                } else {
                    Text(service.pricingModel == .customQuote ? "Demander un devis" : "Réserver")
                        .fontWeight(.semibold)
                }
            }
        }
        .primaryButton(isLoading: isLoading, size: .large)
        .padding(.horizontal, Spacing.screenPadding)
    }
}

// MARK: - Skeleton Views

struct ServiceHeaderSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Skeleton(width: 100, height: 20, cornerRadius: CornerRadius.full)
            Skeleton(height: 28)
            Skeleton(width: 150, height: 20)
            HStack {
                Skeleton(.circle, width: 32, height: 32)
                Skeleton(width: 100, height: 16)
                Spacer()
                Skeleton(width: 60, height: 16)
            }
        }
    }
}

struct ServiceDescriptionSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Skeleton(width: 100, height: 20)
            Skeleton(height: 16)
            Skeleton(width: .random(in: 200...300), height: 16)
            Skeleton(width: .random(in: 150...250), height: 16)
        }
    }
}

struct ServicePricingSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Skeleton(width: 80, height: 20)
            HStack {
                Skeleton(width: 100, height: 28)
                Skeleton(width: 60, height: 16)
            }
            ForEach(0..<3) { _ in
                HStack {
                    Skeleton(width: .random(in: 100...200), height: 16)
                    Spacer()
                    Skeleton(width: 80, height: 16)
                }
            }
        }
    }
}

struct ProviderSectionSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Skeleton(width: 100, height: 20)
            HStack {
                Skeleton(.circle, width: 56, height: 56)
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Skeleton(width: 150, height: 22)
                    Skeleton(width: 200, height: 16)
                    HStack {
                        Skeleton(width: 80, height: 16)
                        Skeleton(width: 80, height: 16)
                    }
                }
            }
        }
    }
}

struct LocationAvailabilitySkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Skeleton(width: 150, height: 20)
            Skeleton(width: .random(in: 150...250), height: 16)
            Skeleton(width: .random(in: 150...250), height: 16)
            HStack {
                ForEach(0..<5) { _ in
                    Skeleton(width: 50, height: 60, cornerRadius: CornerRadius.md)
                }
            }
        }
    }
}

struct ReviewsSectionSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Skeleton(width: 120, height: 20)
            HStack {
                Skeleton(width: 60, height: 48)
                VStack {
                    ForEach(0..<5) { _ in
                        Skeleton(height: 8)
                    }
                }
            }
        }
    }
}