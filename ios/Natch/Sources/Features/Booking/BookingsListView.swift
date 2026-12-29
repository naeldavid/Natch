import SwiftUI

@MainActor
final class BookingsListViewModel: ObservableObject {
    enum Filter: String, CaseIterable, Identifiable {
        case all = "all"
        case active = "active"
        case past = "past"

        var id: String { rawValue }
        var label: String {
            switch self {
            case .all: return "Toutes"
            case .active: return "En cours"
            case .past: return "Passées"
            }
        }
    }

    @Published var filter: Filter = .all
    @Published var bookings: [BookingListItem] = []
    @Published var cursor: String?
    @Published var hasMore = false
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    /// Statuses shown under "En cours".
    private var activeStatuses: Set<BookingStatus> { [.pending, .accepted, .confirmed, .inProgress] }

    func load(reset: Bool = true) async {
        if reset {
            isLoading = true
            error = nil
        }
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            let page = try await container.bookings.list(role: .customer, cursor: reset ? nil : cursor)
            if reset {
                bookings = filtered(page.data)
            } else {
                bookings.append(contentsOf: filtered(page.data))
            }
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, let cursor else { return }
        do {
            let page = try await container.bookings.list(role: .customer, cursor: cursor)
            bookings.append(contentsOf: filtered(page.data))
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Non-fatal.
        }
    }

    func setFilter(_ newFilter: Filter) async {
        filter = newFilter
        // Re-fetch from scratch: the server doesn't support "active/past"
        // directly, so we filter client-side over fetched rows.
        await load(reset: true)
    }

    private func filtered(_ items: [BookingListItem]) -> [BookingListItem] {
        switch filter {
        case .all: return items
        case .active: return items.filter { activeStatuses.contains($0.status) }
        case .past: return items.filter { $0.status.isFinal }
        }
    }
}

struct BookingsListView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel = BookingsListViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading && viewModel.bookings.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.bookings.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.bookings.isEmpty {
                EmptyState(
                    title: "Aucune réservation",
                    description: "Réservez votre premier service pour le voir apparaître ici.",
                    systemImage: "calendar"
                )
            } else {
                list
            }
        }
        .navigationTitle("Mes réservations")
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                Picker("Filtre", selection: Binding(
                    get: { viewModel.filter },
                    set: { newFilter in
                        Task { await viewModel.setFilter(newFilter) }
                    }
                )) {
                    ForEach(BookingsListViewModel.Filter.allCases) { filter in
                        Text(filter.label).tag(filter)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal, Spacing.screenPadding)

                ForEach(viewModel.bookings) { booking in
                    BookingCard(booking: booking)
                        .onTapGesture {
                            router.push(.bookingDetail(booking.id), on: .bookings)
                        }
                        .onAppear {
                            if booking.id == viewModel.bookings.last?.id {
                                Task { await viewModel.loadMore() }
                            }
                        }
                }

                if viewModel.isLoading {
                    LoadingState(label: "Chargement…")
                        .frame(height: 80)
                }
            }
            .padding(.vertical, Spacing.md)
        }
    }
}