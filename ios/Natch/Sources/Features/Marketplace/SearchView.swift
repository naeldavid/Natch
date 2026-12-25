import SwiftUI

struct SearchSheetView: View {
    @Binding var searchText: String
    @EnvironmentObject var marketplaceService: MarketplaceService
    @EnvironmentObject var userDefaults: UserDefaultsService
    @Environment(\.dismiss) private var dismiss
    @State private var showSuggestions = true
    @FocusState private var isFocused: Bool
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                // Search field
                HStack(spacing: Spacing.md) {
                    Image.system(AppIcon.search, size: IconSize.md)
                        .foregroundColor(.textTertiary)
                    
                    TextField("Rechercher un service...", text: $searchText)
                        .font(.nBody)
                        .focused($isFocused)
                        .submitLabel(.search)
                        .onSubmit {
                            performSearch()
                        }
                    
                    if !searchText.isEmpty {
                        Button(action: { searchText = "" }) {
                            Image.system(AppIcon.xmark, size: IconSize.sm)
                                .foregroundColor(.textTertiary)
                        }
                    }
                }
                .padding(.horizontal, Spacing.lg)
                .padding(.vertical, Spacing.md)
                .background(Color.surface)
                .cornerRadius(CornerRadius.md)
                .padding(.horizontal, Spacing.screenPadding)
                .padding(.vertical, Spacing.md)
                
                if showSuggestions && (searchText.isEmpty || marketplaceService.searchSuggestions.isEmpty) {
                    // Recent searches
                    if !userDefaults.searchHistory.isEmpty {
                        VStack(alignment: .leading, spacing: Spacing.md) {
                            HStack {
                                Text("Recherches récentes")
                                    .nFootnote()
                                    .foregroundColor(.textTertiary)
                                    .textCase(.uppercase)
                                
                                Spacer()
                                
                                Button("Effacer") {
                                    userDefaults.clearSearchHistory()
                                }
                                .foregroundColor(.primary)
                                .font(.nFootnote)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            ForEach(userDefaults.searchHistory.prefix(5), id: \.self) { term in
                                Button(action: {
                                    searchText = term
                                    performSearch()
                                }) {
                                    HStack {
                                        Image.system(AppIcon.clock, size: IconSize.sm)
                                            .foregroundColor(.textTertiary)
                                        Text(term)
                                            .nBody()
                                            .foregroundColor(.textPrimary)
                                        Spacer()
                                        Image.system(AppIcon.chevronRight, size: IconSize.xs)
                                            .foregroundColor(.textTertiary)
                                    }
                                    .padding(.horizontal, Spacing.screenPadding)
                                    .padding(.vertical, Spacing.md)
                                    .background(Color.surface)
                                }
                                .buttonStyle(PlainButtonStyle())
                            }
                        }
                }
                
                if showSuggestions && !searchText.isEmpty && !marketplaceService.searchSuggestions.isEmpty {
                    VStack(alignment: .leading, spacing: Spacing.md) {
                        Text("Suggestions")
                            .nFootnote()
                            .foregroundColor(.textTertiary)
                            .textCase(.uppercase)
                            .padding(.horizontal, Spacing.screenPadding)
                        
                        ForEach(marketplaceService.searchSuggestions, id: \.self) { suggestion in
                            Button(action: {
                                searchText = suggestion
                                performSearch()
                            }) {
                                HStack {
                                    Image.system(AppIcon.search, size: IconSize.sm)
                                        .foregroundColor(.primary)
                                    Text(suggestion)
                                        .nBody()
                                        .foregroundColor(.textPrimary)
                                    Spacer()
                                }
                                .padding(.horizontal, Spacing.screenPadding)
                                .padding(.vertical, Spacing.md)
                                .background(Color.surface)
                            }
                            .buttonStyle(PlainButtonStyle())
                        }
                    }
                }
                
                Spacer()
            }
            .navigationTitle("Recherche")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
        .onAppear {
            isFocused = true
        }
    }
    
    private func performSearch() {
        guard !searchText.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        
        Task {
            await marketplaceService.searchServices(ServiceSearchParams(query: searchText))
        }
        dismiss()
    }
}

struct SearchResultsView: View {
    let params: ServiceSearchParams
    @EnvironmentObject var marketplaceService: MarketplaceService
    @EnvironmentObject var router: AppRouter
    @State private var isLoading = true
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if isLoading {
                    LoadingState()
                } else if marketplaceService.searchResults.isEmpty {
                    EmptyState.noSearchResults(query: params.query)
                } else {
                    ServiceListView(
                        services: marketplaceService.searchResults,
                        isLoadingMore: false,
                        onLoadMore: {},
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
            .navigationTitle("Résultats")
            .navigationBarTitleDisplayMode(.inline)
        }
        .task {
            await marketplaceService.searchServices(params)
            isLoading = false
        }
    }
}

struct CategoryDetailView: View {
    let categoryId: String
    @EnvironmentObject var marketplaceService: MarketplaceService
    @EnvironmentObject var router: AppRouter
    @State private var services: [Service] = []
    @State private var isLoading = true
    @State private var category: Category?
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if isLoading {
                    LoadingState()
                } else if services.isEmpty {
                    EmptyState.noServicesInCategory()
                } else {
                    ServiceListView(
                        services: services,
                        isLoadingMore: false,
                        onLoadMore: {},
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
            .navigationTitle(category?.nameFr ?? "Catégorie")
            .navigationBarTitleDisplayMode(.large)
        }
        .task {
            // Fetch category and services
            isLoading = false
        }
    }
}

struct FavoritesView: View {
    @EnvironmentObject var marketplaceService: MarketplaceService
    @EnvironmentObject var router: AppRouter
    @State private var favoriteServices: [Service] = []
    @State private var favoriteProviders: [ProviderSummary] = []
    @State private var selectedTab = 0
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("", selection: $selectedTab) {
                    Text("Services").tag(0)
                    Text("Prestataires").tag(1)
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, Spacing.screenPadding)
                .padding(.vertical, Spacing.md)
                .background(Color.surface)
                
                TabView(selection: $selectedTab) {
                    if favoriteServices.isEmpty {
                        EmptyState.noFavorites()
                    } else {
                        ServiceListView(
                            services: favoriteServices,
                            isLoadingMore: false,
                            onLoadMore: {},
                            onServiceTap: { service in
                                router.navigateToServiceDetail(service.id)
                            },
                            onFavorite: { service in
                                Task {
                                    try? await marketplaceService.removeFavoriteService(service.id)
                                }
                            }
                        )
                    }
                    .tag(0)
                    
                    if favoriteProviders.isEmpty {
                        EmptyState(
                            illustration: .providers,
                            title: "Aucun prestataire favori",
                            message: "Ajoutez des prestataires à vos favoris pour les retrouver ici"
                        )
                    } else {
                        ProviderListView(providers: favoriteProviders)
                    }
                    .tag(1)
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
            }
            .navigationTitle("Favoris")
            .navigationBarTitleDisplayMode(.large)
        }
    }
}

struct RecentlyViewedView: View {
    @EnvironmentObject var marketplaceService: MarketplaceService
    @EnvironmentObject var router: AppRouter
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if marketplaceService.recentlyViewed.isEmpty {
                    EmptyState(
                        illustration: .services,
                        title: "Rien vu récemment",
                        message: "Les services que vous consultez apparaîtront ici"
                    )
                } else {
                    ServiceListView(
                        services: marketplaceService.recentlyViewed,
                        isLoadingMore: false,
                        onLoadMore: {},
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
            .navigationTitle("Récemment vus")
            .navigationBarTitleDisplayMode(.large)
        }
    }
}

struct ProviderListView: View {
    let providers: [ProviderSummary]
    
    var body: some View {
        List {
            ForEach(providers) { provider in
                ProviderCard(provider: ProviderListItem(
                    id: provider.id,
                    businessName: provider.businessName,
                    description: provider.description,
                    avatarUrl: provider.avatarURL,
                    isVerified: provider.isVerified,
                    categories: [],
                    rating: provider.averageRating,
                    reviewCount: provider.totalReviews,
                    completedJobs: provider.totalCompletedBookings
                )) {
                    // Navigate to provider
                }
                .listRowSeparator(.hidden)
                .listRowInsets(EdgeInsets(
                    top: Spacing.sm,
                    leading: Spacing.screenPadding,
                    bottom: Spacing.sm,
                    trailing: Spacing.screenPadding
                ))
            }
            .listStyle(.plain)
            .background(Color.background)
        }
    }
}

struct LocationPickerSheet: View {
    @Binding var selectedLocation: HomeView.LocationDisplay?
    @Environment(\.dismiss) private var dismiss
    @State private var searchText = ""
    @State private var locations: [LocationItem] = []
    
    struct LocationItem: Identifiable {
        let id = UUID()
        let city: String
        let region: String
    }
    
    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        Image.system(AppIcon.search, size: IconSize.md)
                            .foregroundColor(.textTertiary)
                        TextField("Rechercher une ville...", text: $searchText)
                    }
                }
                
                Section("Villes populaires") {
                    ForEach(locations) { location in
                        Button(action: {
                            selectedLocation = HomeView.LocationDisplay(
                                city: location.city,
                                region: location.region
                            )
                            dismiss()
                        }) {
                            HStack {
                                Image.system(AppIcon.location, size: IconSize.md)
                                    .foregroundColor(.primary)
                                VStack(alignment: .leading) {
                                    Text(location.city)
                                        .nBody()
                                        .foregroundColor(.textPrimary)
                                    Text(location.region)
                                        .nCaption1()
                                        .foregroundColor(.textTertiary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Choisir une ville")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }
}

struct ShareSheetView: View {
    let service: Service
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            VStack(spacing: Spacing.lg) {
                Text("Partager ce service")
                    .nTitle3()
                
                // Share options
                ShareLink(item: "Découvrez \(service.titleFr) sur Natch !") {
                    Label("Partager via...", systemImage: "square.and.arrow.up")
                        .frame(maxWidth: .infinity)
                }
                .primaryButton()
                
                Button("Copier le lien") {
                    // Copy link
                }
                .secondaryButton()
                
                Spacer()
            }
            .padding(Spacing.huge)
            .navigationTitle("Partager")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
            }
        }
    }
}

struct ReportSheetView: View {
    let type: String
    let id: String
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var selectedReason: String = "Autre"
    @State private var description = ""
    
    private let reasons = [
        "Spam", "Fraude", "Contenu inapproprié",
        "Prestataire absent", "Mauvaise qualité",
        "Problème de paiement", "Harcèlement", "Autre"
    ]
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Motif du signalement") {
                    Picker("Motif", selection: $selectedReason) {
                        ForEach(reasons, id: \.self) { reason in
                            Text(reason).tag(reason)
                        }
                    }
                }
                
                Section("Description (optionnel)") {
                    TextEditor(text: $description)
                        .frame(minHeight: 100)
                }
            }
            .navigationTitle("Signaler")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Envoyer") {
                        // Submit report
                        dismiss()
                    }
                }
            }
        }
    }
}

struct BookingActionSheet: View {
    let booking: Booking
    let action: AppRouter.BookingAction
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    
    var body: some View {
        NavigationStack {
            VStack(spacing: Spacing.lg) {
                Text(actionTitle)
                    .nTitle3()
                
                Text(actionMessage)
                    .nBody()
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
                
                if action == .cancel {
                    TextField("Raison (optionnel)", text: $reason, axis: .vertical)
                        .textFieldStyle(StandardTextFieldStyle())
                }
                
                Button(actionTitle) {
                    // Confirm action
                    dismiss()
                }
                .primaryButton()
                
                Button("Annuler") {
                    dismiss()
                }
                .tertiaryButton()
            }
            .padding(Spacing.huge)
            .navigationTitle(actionTitle)
            .navigationBarTitleDisplayMode(.inline)
        }
    }
    
    private var actionTitle: String {
        switch action {
        case .cancel: return "Annuler la réservation"
        case .reschedule: return "Reporter la réservation"
        case .contact: return "Contacter le prestataire"
        case .complete: return "Marquer comme terminée"
        case .review: return "Laisser un avis"
        }
    }
    
    private var actionMessage: String {
        switch action {
        case .cancel: return "Êtes-vous sûr de vouloir annuler cette réservation ?"
        case .reschedule: return "Sélectionnez une nouvelle date et heure"
        case .contact: return "Ouvrir la conversation avec le prestataire"
        case .complete: return "Confirmer que la prestation est terminée"
        case .review: return "Partagez votre expérience"
        }
    }
}

struct DatePickerSheet: View {
    let selectedDate: Date
    let onSelect: (Date) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var tempDate: Date
    
    init(selectedDate: Date, onSelect: @escaping (Date) -> Void) {
        self.selectedDate = selectedDate
        self.onSelect = onSelect
        _tempDate = State(initialValue: selectedDate)
    }
    
    var body: some View {
        NavigationStack {
            VStack {
                DatePicker(
                    "Sélectionner une date",
                    selection: $tempDate,
                    in: Date()...Calendar.current.date(byAdding: .day, value: 90, to: Date())!,
                    displayedComponents: .date
                )
                .datePickerStyle(.graphical)
                .tint(.primary)
                .padding()
                
                Spacer()
                
                Button("Confirmer") {
                    onSelect(tempDate)
                    dismiss()
                }
                .primaryButton()
                .padding()
            }
            .navigationTitle("Choisir une date")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }
}

struct TimePickerSheet: View {
    let selectedTime: Date
    let onSelect: (Date) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var tempTime: Date
    
    init(selectedTime: Date, onSelect: @escaping (Date) -> Void) {
        self.selectedTime = selectedTime
        self.onSelect = onSelect
        _tempTime = State(initialValue: selectedTime)
    }
    
    var body: some View {
        NavigationStack {
            VStack {
                DatePicker(
                    "Sélectionner une heure",
                    selection: $tempTime,
                    displayedComponents: .hourAndMinute
                )
                .datePickerStyle(.wheel)
                .labelsHidden()
                .padding()
                
                Spacer()
                
                Button("Confirmer") {
                    onSelect(tempTime)
                    dismiss()
                }
                .primaryButton()
                .padding()
            }
            .navigationTitle("Choisir une heure")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }
}

struct ImagePickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        Text("Sélectionner une image")
    }
}

struct CameraSheet: View {
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        Text("Ouvrir la caméra")
    }
}

struct DocumentPickerSheet: View {
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        Text("Sélectionner un document")
    }
}

struct ImageViewerView: View {
    let urls: [URL]
    let initialIndex: Int
    @Environment(\.dismiss) private var dismiss
    @State private var currentIndex: Int
    
    init(urls: [URL], initialIndex: Int) {
        self.urls = urls
        self.initialIndex = initialIndex
        _currentIndex = State(initialValue: initialIndex)
    }
    
    var body: some View {
        NavigationStack {
            TabView(selection: $currentIndex) {
                ForEach(urls.indices, id: \.self) { index in
                    AsyncImage(url: urls[index]) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fit)
                        case .failure:
                            Image.system("photo", size: 64)
                                .foregroundColor(.textTertiary)
                        case .empty:
                            ProgressView()
                        @unknown default:
                            EmptyView()
                        }
                    }
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .always))
            .background(Color.black)
            .navigationTitle("\(currentIndex + 1) / \(urls.count)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
            }
        }
    }
}