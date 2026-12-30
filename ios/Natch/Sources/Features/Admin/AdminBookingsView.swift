import SwiftUI

@MainActor
final class AdminBookingsViewModel: ObservableObject {
    @Published var bookings: [AdminBookingRow] = []
    @Published var statusFilter: BookingStatus?
    @Published var searchText = ""
    @Published var isLoading = false
    @Published var isLoadingMore = false
    @Published var error: APIError?
    @Published var hasMore = false

    private var cursor: String?
    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    var queryKey: String {
        "\(statusFilter?.rawValue ?? "all")|\(searchText)"
    }

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            let page = try await container.admin.bookings(
                status: statusFilter?.rawValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: nil,
                limit: 25
            )
            bookings = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
            if bookings.isEmpty { hasMore = false }
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, !isLoadingMore, let cursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await container.admin.bookings(
                status: statusFilter?.rawValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: cursor,
                limit: 25
            )
            bookings.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Non-fatal: keep the rows already loaded.
        }
    }
}

struct AdminBookingsView: View {
    @StateObject private var viewModel: AdminBookingsViewModel

    private let filters: [(BookingStatus?, String)] = [
        (nil, "Toutes"),
        (.pending, "En attente"),
        (.accepted, "Acceptées"),
        (.confirmed, "Confirmées"),
        (.inProgress, "En cours"),
        (.completed, "Terminées"),
        (.disputed, "Litiges"),
        (.cancelled, "Annulées"),
    ]

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: AdminBookingsViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.bookings.isEmpty {
                LoadingState(label: "Chargement des réservations…")
            } else if let error = viewModel.error, viewModel.bookings.isEmpty {
                ErrorState(error: error) {
                    Task { await viewModel.load() }
                }
            } else if viewModel.bookings.isEmpty {
                VStack(spacing: 0) {
                    filterBar
                    EmptyState(
                        title: "Aucune réservation",
                        description: "Aucune réservation ne correspond à ce filtre.",
                        systemImage: "calendar"
                    )
                }
            } else {
                list
            }
        }
        .navigationTitle("Réservations")
        .searchable(
            text: $viewModel.searchText,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: "N° de réservation…"
        )
        .background(Color.background.ignoresSafeArea())
        .task(id: viewModel.queryKey) {
            do {
                try await Task.sleep(for: .milliseconds(300))
            } catch {
                return
            }
            await viewModel.load()
        }
    }

    private var filterBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Spacing.sm) {
                ForEach(Array(filters.enumerated()), id: \.offset) { _, filter in
                    CategoryChip(
                        title: filter.1,
                        isSelected: viewModel.statusFilter == filter.0
                    ) {
                        viewModel.statusFilter = filter.0
                    }
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.sm)
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                filterBar
                    .padding(.horizontal, -Spacing.screenPadding)

                if let error = viewModel.error {
                    ErrorBanner(message: error.errorDescription ?? "Erreur de chargement")
                }

                ForEach(viewModel.bookings) { booking in
                    bookingCard(booking)
                        .onAppear {
                            if booking.id == viewModel.bookings.last?.id {
                                Task { await viewModel.loadMore() }
                            }
                        }
                }

                if viewModel.isLoadingMore {
                    ProgressView()
                        .tint(.brand)
                        .padding(.vertical, Spacing.sm)
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.md)
        }
        .refreshable { await viewModel.load() }
    }

    private func bookingCard(_ booking: AdminBookingRow) -> some View {
        NatchCard(padding: Spacing.md) {
            VStack(alignment: .leading, spacing: Spacing.sm) {
                HStack(alignment: .top, spacing: Spacing.sm) {
                    Text(booking.bookingNumber)
                        .nSubheadline
                        .font(.system(.subheadline, design: .monospaced))
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                    Spacer(minLength: Spacing.sm)
                    AnyStatusBadge(booking.status)
                }

                Label(booking.scheduledStartAt.nDateTimeString, systemImage: "calendar")
                    .nFootnote
                    .foregroundColor(.textSecondary)

                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: Spacing.xs) {
                        Image.nSymbol("person", size: 12)
                            .foregroundColor(.textTertiary)
                        Text(booking.customerDisplay)
                            .nFootnote
                            .foregroundColor(.textSecondary)
                            .lineLimit(1)
                    }
                    HStack(spacing: Spacing.xs) {
                        Image.nSymbol("briefcase", size: 12)
                            .foregroundColor(.textTertiary)
                        Text(booking.providerBusinessName ?? "—")
                            .nFootnote
                            .foregroundColor(.textSecondary)
                            .lineLimit(1)
                    }
                }

                Divider()

                HStack {
                    Text("Créée le \(booking.createdAt.nShortDateString)")
                        .nCaption1
                        .foregroundColor(.textTertiary)
                    Spacer()
                    Text(booking.totalAmountXof.formattedXOF())
                        .nHeadline
                        .foregroundColor(.textPrimary)
                }
            }
        }
    }
}
