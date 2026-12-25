import SwiftUI

struct ExploreView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var marketplaceService = ServiceContainer.shared.marketplaceService
    @State private var searchParams = ServiceSearchParams()
    @State private var showingFilters = false
    @State private var showingSort = false
    @State private var isLoadingMore = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                VStack(spacing: 0) {
                    // Search & Filter Bar
                    ExploreSearchBar(
                        searchText: $searchParams.query,
                        onSearch: { Task { await performSearch() } },
                        onFilter: { showingFilters = true },
                        onSort: { showingSort = true },
                        sortOption: searchParams.sort
                    )
                    .padding(.horizontal, Spacing.screenPadding)
                    .padding(.vertical, Spacing.md)
                    .background(Color.surface)
                    
                    // Active filters indicator
                    if hasActiveFilters {
                        ActiveFiltersView(params: searchParams) {
                            clearFilters()
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                        .padding(.vertical, Spacing.sm)
                        .background(Color.primaryLight)
                    }
                    
                    // Results
                    if marketplaceService.isLoading && marketplaceService.searchResults.isEmpty {
                        LoadingState()
                    } else if marketplaceService.searchResults.isEmpty && !searchParams.query.isEmpty {
                        EmptyState.noSearchResults(query: searchParams.query)
                    } else if marketplaceService.searchResults.isEmpty && searchParams.query.isEmpty {
                        EmptyState(
                            illustration: .services,
                            title: "Découvrez nos services",
                            message: "Utilisez la recherche ou les filtres pour trouver le service idéal"
                        )
                    } else {
                        ServiceListView(
                            services: marketplaceService.searchResults,
                            isLoadingMore: isLoadingMore,
                            onLoadMore: loadMore,
                            onServiceTap: { service in
                                router.navigateToServiceDetail(service.id)
                            },
                            onFavorite: { service in
                                Task {
                                    if service.isFavorite == true {
                                        try? await marketplaceService.removeFavoriteService(service.id)
                                    } else {
                                        try? await marketplaceService.addFavoriteService(service.id)
                                    }
                                }
                            }
                        )
                    }
                }
            }
            .navigationTitle("Explorer")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { showingFilters = true }) {
                        Image.system(AppIcon.filter, size: IconSize.md)
                    }
                }
            }
            .sheet(isPresented: $showingFilters) {
                FilterSheetView(params: $searchParams)
            }
            .sheet(isPresented: $showingSort) {
                SortSheetView(selectedSort: $searchParams.sort)
            }
        }
        .onAppear {
            if marketplaceService.searchResults.isEmpty {
                Task { await performSearch() }
            }
        }
    }
    
    private var hasActiveFilters: Bool {
        searchParams.categoryId != nil ||
        searchParams.subcategoryId != nil ||
        searchParams.minPrice != nil ||
        searchParams.maxPrice != nil ||
        searchParams.minRating != nil ||
        searchParams.sort != .relevance
    }
    
    private func clearFilters() {
        searchParams = ServiceSearchParams(query: searchParams.query)
        Task { await performSearch() }
    }
    
    private func performSearch() async {
        await marketplaceService.searchServices(searchParams)
    }
    
    private func loadMore() async {
        guard !isLoadingMore,
              marketplaceService.searchResults.count < 1000,
              let cursor = nil else { return } // Would need cursor from pagination
        
        isLoadingMore = true
        // In real implementation, use cursor from last response
        isLoadingMore = false
    }
}

struct ExploreSearchBar: View {
    @Binding var searchText: String
    let onSearch: () -> Void
    let onFilter: () -> Void
    let onSort: () -> Void
    let sortOption: ServiceSearchParams.SortOption
    @FocusState private var isFocused: Bool
    
    var body: some View {
        HStack(spacing: Spacing.sm) {
            // Search field
            HStack(spacing: Spacing.sm) {
                Image.system(AppIcon.search, size: IconSize.md)
                    .foregroundColor(.textTertiary)
                
                TextField("Rechercher...", text: $searchText)
                    .font(.nBody)
                    .focused($isFocused)
                    .submitLabel(.search)
                    .onSubmit(onSearch)
                
                if !searchText.isEmpty {
                    Button(action: { searchText = "" }) {
                        Image.system(AppIcon.xmark, size: IconSize.sm)
                            .foregroundColor(.textTertiary)
                    }
                }
            }
            .padding(.horizontal, Spacing.lg)
            .padding(.vertical, Spacing.md)
            .background(Color.surfaceHover)
            .cornerRadius(CornerRadius.md)
            
            // Filter button
            Button(action: onFilter) {
                Image.system(AppIcon.filter, size: IconSize.lg)
                    .foregroundColor(.primary)
                    .frame(width: 44, height: 44)
                    .background(Color.surface)
                    .cornerRadius(CornerRadius.md)
                    .overlay(
                        RoundedRectangle(cornerRadius: CornerRadius.md)
                            .stroke(Color.border, lineWidth: 1)
                    )
            }
            
            // Sort button
            Button(action: onSort) {
                HStack(spacing: Spacing.xs) {
                    Image.system("arrow.up.arrow.down", size: IconSize.sm)
                    Text(sortOption.displayName)
                        .nCaption1()
                        .fontWeight(.medium)
                }
                .foregroundColor(.primary)
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(Color.primaryLight)
                .cornerRadius(CornerRadius.full)
            }
        }
    }
}

struct ActiveFiltersView: View {
    let params: ServiceSearchParams
    let onClear: () -> Void
    
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Spacing.sm) {
                Button(action: onClear) {
                    HStack(spacing: Spacing.xs) {
                        Image.system(AppIcon.xmark, size: IconSize.xs)
                        Text("Tout effacer")
                            .nCaption2()
                            .fontWeight(.medium)
                    }
                    .foregroundColor(.primary)
                    .padding(.horizontal, Spacing.sm)
                    .padding(.vertical, Spacing.xs)
                    .background(Color.primaryLight)
                    .cornerRadius(CornerRadius.full)
                }
                
                if let categoryId = params.categoryId {
                    FilterChip(title: "Catégorie", value: categoryId) {
                        params.categoryId = nil
                    }
                }
                
                if let minPrice = params.minPrice {
                    FilterChip(title: "Min", value: "\(minPrice.formattedXOFShort())") {
                        params.minPrice = nil
                    }
                }
                
                if let maxPrice = params.maxPrice {
                    FilterChip(title: "Max", value: "\(maxPrice.formattedXOFShort())") {
                        params.maxPrice = nil
                    }
                }
                
                if let minRating = params.minRating {
                    FilterChip(title: "Note ≥", value: "\(minRating)★") {
                        params.minRating = nil
                    }
                }
                
                if params.sort != .relevance {
                    FilterChip(title: "Tri", value: params.sort.displayName) {
                        params.sort = .relevance
                    }
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct FilterChip: View {
    let title: String
    let value: String
    let onRemove: () -> Void
    
    var body: some View {
        HStack(spacing: Spacing.xs) {
            Text(title)
                .nCaption2()
                .foregroundColor(.textSecondary)
            
            Text(value)
                .nCaption2()
                .fontWeight(.medium)
                .foregroundColor(.primary)
            
            Button(action: onRemove) {
                Image.system(AppIcon.xmark, size: IconSize.xs)
                    .foregroundColor(.textTertiary)
            }
        }
        .padding(.horizontal, Spacing.sm)
        .padding(.vertical, Spacing.xs)
        .background(Color.surface)
        .cornerRadius(CornerRadius.full)
        .overlay(
            RoundedRectangle(cornerRadius: CornerRadius.full)
                .stroke(Color.border, lineWidth: 1)
        )
    }
}

struct FilterSheetView: View {
    @Binding var params: ServiceSearchParams
    @Environment(\.dismiss) private var dismiss
    @State private var tempParams: ServiceSearchParams
    
    init(params: Binding<ServiceSearchParams>) {
        self._params = params
        self._tempParams = State(initialValue: params.wrappedValue)
    }
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Prix") {
                    HStack {
                        TextField("Min (FCFA)", value: $tempParams.minPrice, format: .number)
                            .keyboardType(.numberPad)
                        Text("à")
                        TextField("Max (FCFA)", value: $tempParams.maxPrice, format: .number)
                            .keyboardType(.numberPad)
                    }
                }
                
                Section("Note minimale") {
                    Picker("Note", selection: $tempParams.minRating) {
                        Text("Toutes").tag(nil as Int?)
                        ForEach(1...5, id: \.self) { rating in
                            Text("\(rating)★ et plus").tag(rating as Int?)
                        }
                    }
                }
                
                Section("Trier par") {
                    Picker("Tri", selection: $tempParams.sort) {
                        ForEach(ServiceSearchParams.SortOption.allCases, id: \.self) { option in
                            Text(option.displayName).tag(option)
                        }
                    }
                }
            }
            .navigationTitle("Filtres")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Appliquer") {
                        params = tempParams
                        dismiss()
                    }
                }
                
                ToolbarItem(placement: .bottomBar) {
                    Button("Effacer tout", role: .destructive) {
                        tempParams = ServiceSearchParams(query: tempParams.query)
                    }
                }
            }
        }
    }
}

struct SortSheetView: View {
    @Binding var selectedSort: ServiceSearchParams.SortOption
    @Environment(\.dismiss) private var dismiss
    
    init(selectedSort: Binding<ServiceSearchParams.SortOption> = .constant(.relevance)) {
        self._selectedSort = selectedSort
    }
    
    var body: some View {
        NavigationStack {
            List {
                ForEach(ServiceSearchParams.SortOption.allCases, id: \.self) { option in
                    Button(action: {
                        selectedSort = option
                        dismiss()
                    }) {
                        HStack {
                            Text(option.displayName)
                                .foregroundColor(.textPrimary)
                            Spacer()
                            if selectedSort == option {
                                Image.system(AppIcon.checkmark, size: IconSize.sm)
                                    .foregroundColor(.primary)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Trier par")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }
}

struct ServiceListView: View {
    let services: [Service]
    let isLoadingMore: Bool
    let onLoadMore: () async -> Void
    let onServiceTap: (Service) -> Void
    let onFavorite: (Service) -> Void
    
    var body: some View {
        List {
            ForEach(services) { service in
                ServiceRowView(
                    service: service.toListItem(),
                    onTap: { onServiceTap(service) },
                    onFavorite: { onFavorite(service) }
                )
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(
                    top: Spacing.sm,
                    leading: Spacing.screenPadding,
                    bottom: Spacing.sm,
                    trailing: Spacing.screenPadding
                ))
                .onAppear {
                    if service == services.last {
                        Task { await onLoadMore() }
                    }
                }
            }
            
            if isLoadingMore {
                HStack {
                    Spacer()
                    ProgressView()
                        .padding(Spacing.lg)
                    Spacer()
                }
                .listRowSeparator(.hidden)
            }
        }
        .listStyle(.plain)
        .background(Color.background)
    }
}

struct ServiceRowView: View {
    let service: ServiceListItem
    let onTap: () -> Void
    let onFavorite: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: Spacing.md) {
                // Image
                AsyncImage(url: service.imageUrl) { phase in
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
                            .overlay(ProgressView().scaleEffect(0.8))
                    @unknown default:
                        Rectangle().fill(Color.border)
                    }
                }
                .frame(width: 80, height: 80)
                .aspectRatio(1, contentMode: .fill)
                .clipped()
                .cornerRadius(CornerRadius.md)
                
                // Content
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    HStack(spacing: Spacing.sm) {
                        Text(service.categoryName)
                            .font(.nCaption2)
                            .foregroundColor(.primary)
                            .padding(.horizontal, Spacing.sm)
                            .padding(.vertical, Spacing.xs)
                            .background(Color.primaryLight)
                            .cornerRadius(CornerRadius.full)
                        
                        if service.providerVerified {
                            Image.system(AppIcon.verified, size: IconSize.xs)
                                .foregroundColor(.success)
                        }
                    }
                    
                    Text(service.title)
                        .font(.nSubheadline)
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                        .lineLimit(2)
                    
                    Text(service.providerName)
                        .font(.nCaption1)
                        .foregroundColor(.textSecondary)
                    
                    HStack(spacing: Spacing.md) {
                        HStack(spacing: Spacing.xs) {
                            Image.system(AppIcon.starFill, size: IconSize.xs)
                                .foregroundColor(.accent)
                            Text(String(format: "%.1f", service.rating))
                                .font(.nCaption1)
                                .foregroundColor(.textSecondary)
                        }
                        
                        Spacer()
                        
                        VStack(alignment: .trailing, spacing: 0) {
                            Text(service.formattedPrice)
                                .font(.nSubheadline)
                                .fontWeight(.semibold)
                                .foregroundColor(.textPrimary)
                            if let unit = service.priceUnit {
                                Text(unit)
                                    .font(.nCaption2)
                                    .foregroundColor(.textTertiary)
                            }
                        }
                    }
                }
                
                Spacer()
                
                Button(action: onFavorite) {
                    Image.system(
                        service.isFavorite ? AppIcon.favorited : AppIcon.favorite,
                        size: IconSize.lg
                    )
                    .foregroundColor(service.isFavorite ? .error : .textTertiary)
                }
                .buttonStyle(PlainButtonStyle())
            }
        }
        .padding(.vertical, Spacing.sm)
        .background(Color.surface)
    }
}

struct LoadingState: View {
    var body: some View {
        VStack(spacing: Spacing.lg) {
            ProgressView()
                .scaleEffect(1.5)
            
            Text("Chargement des services...")
                .nBody()
                .foregroundColor(.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.background)
    }
}