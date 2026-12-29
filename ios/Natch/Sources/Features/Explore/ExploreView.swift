import SwiftUI

@MainActor
final class ExploreViewModel: ObservableObject {
    @Published var query = ""
    @Published var categoryId: String?
    @Published var sort: ServiceSearchParams.SortOption = .recent
    @Published var minPrice = ""
    @Published var maxPrice = ""

    @Published var categories: [Category] = []
    @Published var results: [ServiceListItem] = []
    @Published var cursor: String?
    @Published var hasMore = false
    @Published var isLoading = false
    @Published var isLoadingMore = false
    @Published var error: APIError?
    @Published var hasSearched = false

    let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    private var searchParams: ServiceSearchParams {
        var params = ServiceSearchParams()
        params.query = query
        params.categoryId = categoryId
        params.sort = sort
        params.minPrice = Int(minPrice)
        params.maxPrice = Int(maxPrice)
        return params
    }

    func loadCategories() async {
        guard categories.isEmpty else { return }
        categories = (try? await container.catalog.categories()) ?? []
    }

    func search() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            var params = searchParams
            params.cursor = nil
            let page = try await container.catalog.search(params)
            results = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
            hasSearched = true
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func loadMore() async {
        guard hasMore, !isLoadingMore, let cursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            var params = searchParams
            params.cursor = cursor
            let page = try await container.catalog.search(params)
            results.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Load-more failures are non-fatal; keep current results.
        }
    }

    func selectCategory(_ id: String?) {
        categoryId = id
        Task { await search() }
    }

    func setSort(_ option: ServiceSearchParams.SortOption) {
        sort = option
        Task { await search() }
    }
}

// MARK: - Reusable results list

struct ServiceResultsList: View {
    @ObservedObject var viewModel: ExploreViewModel
    let onServiceTap: (String) -> Void

    var body: some View {
        StateWrapper(
            isLoading: viewModel.isLoading && viewModel.results.isEmpty,
            error: viewModel.error,
            isEmpty: viewModel.hasSearched && viewModel.results.isEmpty,
            onRetry: { Task { await viewModel.search() } },
            emptyTitle: "Aucun service trouvé",
            emptyDescription: "Essayez d'autres mots-clés ou filtres.",
            emptyImage: "magnifyingglass"
        ) {
            ScrollView {
                LazyVStack(spacing: Spacing.md) {
                    ForEach(viewModel.results) { service in
                        ServiceCard(service: service)
                            .onTapGesture { onServiceTap(service.id) }
                            .onAppear {
                                if service.id == viewModel.results.last?.id {
                                    Task { await viewModel.loadMore() }
                                }
                            }
                    }
                    if viewModel.isLoadingMore {
                        LoadingState(label: "Chargement…")
                            .frame(height: 80)
                    }
                }
                .padding(.horizontal, Spacing.screenPadding)
                .padding(.vertical, Spacing.md)
            }
        }
    }
}

// MARK: - Explore

struct ExploreView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: ExploreViewModel
    @State private var showFilters = false
    @State private var submittedQuery = ""

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: ExploreViewModel(container: container))
    }

    var body: some View {
        VStack(spacing: 0) {
            searchBar
            categoryChips
            sortBar
            ServiceResultsList(viewModel: viewModel) { id in
                router.push(.serviceDetail(id), on: .explore)
            }
        }
        .background(Color.background.ignoresSafeArea())
        .navigationTitle("Explorer")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await viewModel.loadCategories()
            if viewModel.results.isEmpty {
                await viewModel.search()
            }
        }
        .sheet(isPresented: $showFilters) {
            ExploreFilterSheet(viewModel: viewModel)
        }
    }

    private var searchBar: some View {
        HStack(spacing: Spacing.sm) {
            Image.nSymbol("magnifyingglass", size: 16)
                .foregroundColor(.textTertiary)
            TextField("Rechercher un service…", text: $submittedQuery)
                .nBody
                .submitLabel(.search)
                .onSubmit {
                    viewModel.query = submittedQuery
                    Task { await viewModel.search() }
                }
            if !submittedQuery.isEmpty {
                Button {
                    submittedQuery = ""
                    viewModel.query = ""
                    Task { await viewModel.search() }
                } label: {
                    Image.nSymbol("xmark.circle.fill", size: 16)
                        .foregroundColor(.textTertiary)
                }
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.vertical, Spacing.sm)
    }

    private var categoryChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Spacing.sm) {
                CategoryChip(title: "Tous", isSelected: viewModel.categoryId == nil) {
                    viewModel.selectCategory(nil)
                }
                ForEach(viewModel.categories) { category in
                    CategoryChip(
                        title: category.nameFr,
                        isSelected: viewModel.categoryId == category.id
                    ) {
                        viewModel.selectCategory(category.id)
                    }
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }

    private var sortBar: some View {
        HStack {
            Menu {
                Picker("Trier par", selection: Binding(
                    get: { viewModel.sort },
                    set: { viewModel.setSort($0) }
                )) {
                    ForEach(ServiceSearchParams.SortOption.allCases, id: \.self) { option in
                        Text(option.displayName).tag(option)
                    }
                }
            } label: {
                Label(viewModel.sort.displayName, systemImage: "arrow.up.arrow.down")
                    .nFootnote
                    .foregroundColor(.textSecondary)
            }
            Spacer()
            Button {
                showFilters = true
            } label: {
                Image.nSymbol("slider.horizontal.3", size: 16)
                    .foregroundColor(.brand)
            }
            .accessibilityLabel("Filtres")
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.bottom, Spacing.sm)
    }
}

struct CategoryChip: View {
    let title: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .nFootnote
                .fontWeight(isSelected ? .semibold : .regular)
                .foregroundColor(isSelected ? .textInverse : .textSecondary)
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(isSelected ? Color.brand : Color.surface)
                .clipShape(Capsule())
                .overlay(Capsule().stroke(isSelected ? Color.clear : Color.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Catégorie \(title)")
    }
}

// MARK: - Filter sheet

struct ExploreFilterSheet: View {
    @ObservedObject var viewModel: ExploreViewModel
    @Environment(\.dismiss) private var dismiss
    @State private var minPrice = ""
    @State private var maxPrice = ""

    var body: some View {
        NavigationStack {
            Form {
                Section("Prix (FCFA)") {
                    TextField("Prix minimum", text: $minPrice)
                        .keyboardType(.numberPad)
                    TextField("Prix maximum", text: $maxPrice)
                        .keyboardType(.numberPad)
                }
                Section {
                    Button("Appliquer") {
                        viewModel.minPrice = minPrice
                        viewModel.maxPrice = maxPrice
                        Task { await viewModel.search() }
                        dismiss()
                    }
                    Button("Réinitialiser", role: .destructive) {
                        minPrice = ""
                        maxPrice = ""
                        viewModel.minPrice = ""
                        viewModel.maxPrice = ""
                        Task { await viewModel.search() }
                        dismiss()
                    }
                }
            }
            .navigationTitle("Filtres")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
            .onAppear {
                minPrice = viewModel.minPrice
                maxPrice = viewModel.maxPrice
            }
        }
        .presentationDetents([.medium])
    }
}

// MARK: - Category service list (drill-down)

struct ServiceListView: View {
    @EnvironmentObject private var router: AppRouter
    let categoryId: String
    @StateObject private var viewModel: ExploreViewModel
    @State private var categoryName = ""

    init(categoryId: String, container: ServiceContainer = .shared) {
        self.categoryId = categoryId
        _viewModel = StateObject(wrappedValue: ExploreViewModel(container: container))
    }

    var body: some View {
        VStack(spacing: 0) {
            sortBar
            ServiceResultsList(viewModel: viewModel) { id in
                router.push(.serviceDetail(id), on: .explore)
            }
        }
        .background(Color.background.ignoresSafeArea())
        .navigationTitle(categoryName.isEmpty ? "Services" : categoryName)
        .navigationBarTitleDisplayMode(.inline)
        .task {
            viewModel.categoryId = categoryId
            if categoryName.isEmpty {
                let cats = (try? await viewModel.container.catalog.categories()) ?? []
                categoryName = cats.first(where: { $0.id == categoryId })?.nameFr ?? ""
            }
            await viewModel.search()
        }
    }

    private var sortBar: some View {
        HStack {
            Spacer()
            Menu {
                Picker("Trier par", selection: Binding(
                    get: { viewModel.sort },
                    set: { viewModel.setSort($0) }
                )) {
                    ForEach(ServiceSearchParams.SortOption.allCases, id: \.self) { option in
                        Text(option.displayName).tag(option)
                    }
                }
            } label: {
                Label(viewModel.sort.displayName, systemImage: "arrow.up.arrow.down")
                    .nFootnote
                    .foregroundColor(.textSecondary)
            }
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.vertical, Spacing.sm)
    }
}