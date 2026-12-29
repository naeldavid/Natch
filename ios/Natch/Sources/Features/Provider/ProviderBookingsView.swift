import SwiftUI

@MainActor
final class ProviderBookingsViewModel: ObservableObject {
    @Published var bookings: [BookingListItem] = []
    @Published var cursor: String?
    @Published var hasMore = false
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var statusFilter: String?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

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
            let page = try await container.bookings.list(
                role: .provider,
                status: statusFilter,
                cursor: reset ? nil : cursor
            )
            if reset {
                bookings = page.data
            } else {
                bookings.append(contentsOf: page.data)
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
            let page = try await container.bookings.list(role: .provider, status: statusFilter, cursor: cursor)
            bookings.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Non-fatal.
        }
    }

    func setFilter(_ status: String?) async {
        statusFilter = status
        await load(reset: true)
    }
}

struct ProviderBookingsView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel = ProviderBookingsViewModel()

    private let filters: [(String?, String)] = [
        (nil, "Toutes"),
        ("pending", "En attente"),
        ("accepted", "Acceptées"),
        ("confirmed", "Confirmées"),
        ("in_progress", "En cours"),
        ("completed", "Terminées"),
    ]

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.bookings.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.bookings.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.bookings.isEmpty {
                EmptyState(
                    title: "Aucune réservation",
                    description: "Les demandes de réservation de vos services apparaîtront ici.",
                    systemImage: "calendar"
                )
            } else {
                list
            }
        }
        .navigationTitle("Réservations")
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: Spacing.sm) {
                        ForEach(Array(filters.enumerated()), id: \.offset) { _, filter in
                            CategoryChip(
                                title: filter.1,
                                isSelected: viewModel.statusFilter == filter.0
                            ) {
                                Task { await viewModel.setFilter(filter.0) }
                            }
                        }
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                }

                ForEach(viewModel.bookings) { booking in
                    BookingCard(booking: booking, showsCustomer: true)
                        .onTapGesture {
                            router.pushProvider(.bookingDetail(booking.id), on: .bookings)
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