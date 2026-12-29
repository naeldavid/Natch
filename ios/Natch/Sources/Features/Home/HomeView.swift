import SwiftUI

@MainActor
final class HomeViewModel: ObservableObject {
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var categories: [Category] = []
    @Published var featured: [ServiceListItem] = []
    @Published var popular: [ServiceListItem] = []

    private let container: ServiceContainer

    init(container: ServiceContainer) {
        self.container = container
    }

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            async let cats = container.catalog.categories()
            async let feat = container.catalog.featured()
            async let pop = container.catalog.popular()
            categories = try await cats
            featured = try await feat
            popular = try await pop
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct HomeView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: HomeViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: HomeViewModel(container: container))
    }

    private var greeting: String {
        let hour = Calendar.current.component(.hour, from: Date())
        let name = container.currentUser?.firstName ?? ""
        let base: String
        switch hour {
        case 5..<12: base = "Bonjour"
        case 12..<18: base = "Bon après-midi"
        default: base = "Bonsoir"
        }
        return name.isEmpty ? base : "\(base), \(name)"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.xl) {
                header

                StateWrapper(
                    isLoading: viewModel.isLoading && viewModel.categories.isEmpty,
                    error: viewModel.error,
                    onRetry: { Task { await viewModel.load() } }
                ) {
                    content
                }
            }
            .padding(.bottom, Spacing.xxl)
        }
        .background(Color.background.ignoresSafeArea())
        .refreshable { await viewModel.load() }
        .task { await viewModel.load() }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    router.sheet = .notifications
                } label: {
                    Image.nSymbol("bell", size: 18)
                        .foregroundColor(.textPrimary)
                }
                .accessibilityLabel("Notifications")
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text(greeting)
                .font(.nTitle1)
                .foregroundColor(.textPrimary)

            // Search bar (tap → explore/search)
            Button {
                router.goToTab(.explore)
            } label: {
                HStack(spacing: Spacing.sm) {
                    Image.nSymbol("magnifyingglass", size: 16)
                        .foregroundColor(.textTertiary)
                    Text("Rechercher un service…")
                        .nBody
                        .foregroundColor(.textTertiary)
                    Spacer()
                    Image.nSymbol("slider.horizontal.3", size: 16)
                        .foregroundColor(.brand)
                }
                .padding(Spacing.md)
                .background(Color.surface)
                .nClip(CornerRadius.md)
                .nElevation1()
            }
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.top, Spacing.sm)
    }

    @ViewBuilder
    private var content: some View {
        if !viewModel.categories.isEmpty {
            VStack(alignment: .leading, spacing: Spacing.md) {
                NatchSectionHeader(title: "Catégories")
                    .padding(.horizontal, Spacing.screenPadding)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: Spacing.md) {
                        ForEach(viewModel.categories) { category in
                            CategoryTile(category: category) {
                                router.push(.categoryServices(category.id), on: .home)
                            }
                        }
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                }
            }
        }

        if !viewModel.featured.isEmpty {
            VStack(alignment: .leading, spacing: Spacing.md) {
                NatchSectionHeader(title: "À la une")
                    .padding(.horizontal, Spacing.screenPadding)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: Spacing.md) {
                        ForEach(viewModel.featured) { service in
                            ServiceCard(service: service)
                                .frame(width: 260)
                                .onTapGesture {
                                    router.push(.serviceDetail(service.id), on: .home)
                                }
                        }
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                }
            }
        }

        if !viewModel.popular.isEmpty {
            VStack(alignment: .leading, spacing: Spacing.md) {
                NatchSectionHeader(title: "Populaires")
                    .padding(.horizontal, Spacing.screenPadding)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: Spacing.md) {
                        ForEach(viewModel.popular) { service in
                            ServiceCard(service: service)
                                .frame(width: 260)
                                .onTapGesture {
                                    router.push(.serviceDetail(service.id), on: .home)
                                }
                        }
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                }
            }
        }
    }
}

struct CategoryTile: View {
    let category: Category
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            VStack(spacing: Spacing.sm) {
                ZStack {
                    RoundedRectangle(cornerRadius: CornerRadius.md)
                        .fill(Color.brandLight)
                        .frame(width: 64, height: 64)
                    Image.nSymbol(category.icon ?? "square.grid.2x2", size: 26)
                        .foregroundColor(.brand)
                }
                Text(category.nameFr)
                    .nCaption1
                    .fontWeight(.medium)
                    .foregroundColor(.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.center)
                    .frame(width: 80)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Catégorie \(category.nameFr)")
    }
}