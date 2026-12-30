import SwiftUI

@MainActor
final class AdminDashboardViewModel: ObservableObject {
    @Published var overview: AdminOverview?
    @Published var isLoading = false
    @Published var error: APIError?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = overview == nil
        error = nil
        defer { isLoading = false }
        do {
            overview = try await container.admin.overview()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct AdminDashboardView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: AdminDashboardViewModel

    private let columns = [
        GridItem(.flexible(), spacing: Spacing.md),
        GridItem(.flexible(), spacing: Spacing.md),
    ]

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: AdminDashboardViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.overview == nil {
                LoadingState(label: "Chargement du tableau de bord…")
            } else if let error = viewModel.error, viewModel.overview == nil {
                ErrorState(error: error) {
                    Task { await viewModel.load() }
                }
            } else if let overview = viewModel.overview {
                content(overview)
            }
        }
        .navigationTitle("Tableau de bord")
        .background(Color.background.ignoresSafeArea())
        .task {
            if viewModel.overview == nil {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }

    private func content(_ overview: AdminOverview) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.xl) {
                header

                section("Utilisateurs") {
                    statGrid([
                        AdminStatCard(
                            title: "Clients",
                            value: "\(overview.users.customers)",
                            systemImage: "person.3.fill",
                            tone: .brand
                        ),
                        AdminStatCard(
                            title: "Prestataires",
                            value: "\(overview.users.providers)",
                            systemImage: "briefcase.fill",
                            hint: "\(overview.users.verifiedProviders) vérifiés",
                            tone: .info
                        ),
                        AdminStatCard(
                            title: "Vérifications en attente",
                            value: "\(overview.users.pendingVerifications)",
                            systemImage: "clock.badge.exclamationmark",
                            hint: overview.users.pendingVerifications > 0 ? "Nécessite une action" : "Aucune en attente",
                            tone: overview.users.pendingVerifications > 0 ? .warning : .neutral
                        ),
                        AdminStatCard(
                            title: "Litiges ouverts",
                            value: "\(overview.disputes.open)",
                            systemImage: "exclamationmark.triangle.fill",
                            tone: overview.disputes.open > 0 ? .error : .neutral
                        ),
                    ])
                }

                section("Catalogue & réservations") {
                    statGrid([
                        AdminStatCard(
                            title: "Services",
                            value: "\(overview.catalog.services)",
                            systemImage: "square.stack.3d.up.fill",
                            tone: .brand
                        ),
                        AdminStatCard(
                            title: "Services en revue",
                            value: "\(overview.catalog.pendingReview)",
                            systemImage: "clock.fill",
                            tone: overview.catalog.pendingReview > 0 ? .warning : .neutral
                        ),
                        AdminStatCard(
                            title: "Réservations",
                            value: "\(overview.bookings.total)",
                            systemImage: "calendar",
                            tone: .brand
                        ),
                        AdminStatCard(
                            title: "Réservations terminées",
                            value: "\(overview.bookings.completed)",
                            systemImage: "checkmark.circle.fill",
                            hint: "\(overview.bookings.cancelled) annulées",
                            tone: .success
                        ),
                    ])
                }

                section("Finances") {
                    statGrid([
                        AdminStatCard(
                            title: "Volume transactions",
                            value: overview.financial.transactionVolumeXof.formattedXOF(),
                            systemImage: "chart.line.uptrend.xyaxis",
                            tone: .brand
                        ),
                        AdminStatCard(
                            title: "Revenus commission",
                            value: overview.financial.commissionRevenueXof.formattedXOF(),
                            systemImage: "percent",
                            tone: .success
                        ),
                        AdminStatCard(
                            title: "Part prestataires",
                            value: overview.financial.providerProceedsXof.formattedXOF(),
                            systemImage: "wallet.pass.fill",
                            tone: .info
                        ),
                        AdminStatCard(
                            title: "Décaissements en attente",
                            value: overview.financial.pendingPayoutsXof.formattedXOF(),
                            systemImage: "clock.arrow.circlepath",
                            hint: "\(overview.financial.pendingPayoutsCount) en attente",
                            tone: overview.financial.pendingPayoutsXof > 0 ? .warning : .neutral
                        ),
                    ])
                }

                section("Actions rapides") {
                    VStack(spacing: Spacing.sm) {
                        AdminQuickActionButton(
                            title: "Utilisateurs",
                            subtitle: "Gérer les comptes clients et prestataires",
                            systemImage: "person.2.fill"
                        ) {
                            router.adminSelectedTab = .users
                        }
                        AdminQuickActionButton(
                            title: "Modération",
                            subtitle: "Services en revue et vérifications prestataires",
                            systemImage: "checkmark.shield.fill"
                        ) {
                            router.adminSelectedTab = .moderation
                        }
                        AdminQuickActionButton(
                            title: "Réservations",
                            subtitle: "Superviser toutes les réservations",
                            systemImage: "calendar"
                        ) {
                            router.adminSelectedTab = .bookings
                        }
                    }
                }
            }
            .padding(Spacing.screenPadding)
            .padding(.bottom, Spacing.xxl)
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            Text("Administration Natch")
                .nTitle2
                .foregroundColor(.textPrimary)
            Text("Bonjour \(container.currentUser?.displayName ?? "Admin") · vue d'ensemble de la plateforme")
                .nFootnote
                .foregroundColor(.textSecondary)
        }
    }

    private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            NatchSectionHeader(title: title)
            content()
        }
    }

    private func statGrid(_ cards: [AdminStatCard]) -> some View {
        LazyVGrid(columns: columns, spacing: Spacing.md) {
            ForEach(cards.indices, id: \.self) { index in
                cards[index]
            }
        }
    }
}
