import SwiftUI

@MainActor
final class ProviderEarningsViewModel: ObservableObject {
    @Published var earnings: ProviderEarnings?
    @Published var payouts: [Payout] = []
    @Published var cursor: String?
    @Published var hasMore = false
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    // Payout request
    @Published var payoutAmount = ""
    @Published var isRequestingPayout = false
    @Published var payoutError: APIError?
    @Published var payoutResult: PayoutRequestResult?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = earnings == nil
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            async let earningsResult = container.payments.earnings()
            async let payoutsResult = container.payments.payouts()
            earnings = try await earningsResult
            let page = try await payoutsResult
            payouts = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func loadMorePayouts() async {
        guard hasMore, let cursor else { return }
        do {
            let page = try await container.payments.payouts(cursor: cursor)
            payouts.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Non-fatal.
        }
    }

    func requestPayout() async {
        guard let amount = Int(payoutAmount), amount > 0 else { return }
        isRequestingPayout = true
        payoutError = nil
        payoutResult = nil
        defer { isRequestingPayout = false }
        do {
            payoutResult = try await container.payments.requestPayout(
                amountXof: amount,
                idempotencyKey: UUID().uuidString
            )
            payoutAmount = ""
            await load()
        } catch {
            payoutError = error as? APIError ?? .network(error)
        }
    }
}

struct ProviderEarningsView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel: ProviderEarningsViewModel
    @State private var showPayoutSheet = false

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: ProviderEarningsViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.earnings == nil {
                LoadingState()
            } else if let error = viewModel.error, viewModel.earnings == nil {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if let earnings = viewModel.earnings {
                content(earnings)
            }
        }
        .navigationTitle("Gains")
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
        .sheet(isPresented: $showPayoutSheet) {
            payoutSheet
        }
    }

    @ViewBuilder
    private func content(_ earnings: ProviderEarnings) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                balanceCard(earnings)
                totalsCard(earnings)

                NatchButton("Demander un décaissement", systemImage: "banknote") {
                    showPayoutSheet = true
                }

                if let result = viewModel.payoutResult {
                    payoutResultBanner(result)
                }

                NatchSectionHeader(title: "Historique des décaissements")

                if viewModel.payouts.isEmpty {
                    Text("Aucun décaissement pour le moment.")
                        .nFootnote
                        .foregroundColor(.textTertiary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, Spacing.lg)
                } else {
                    ForEach(viewModel.payouts) { payout in
                        PayoutRow(payout: payout)
                            .onAppear {
                                if payout.id == viewModel.payouts.last?.id {
                                    Task { await viewModel.loadMorePayouts() }
                                }
                            }
                    }
                }
            }
            .padding(Spacing.screenPadding)
            .padding(.bottom, Spacing.xxl)
        }
    }

    private func balanceCard(_ earnings: ProviderEarnings) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Solde disponible")
                .nFootnote
                .foregroundColor(.textSecondary)
            Text(earnings.balance.availableXof.formattedXOF())
                .font(.nLargeTitle)
                .foregroundColor(.brand)
            HStack(spacing: Spacing.lg) {
                BalanceStat(label: "Gains totaux", value: earnings.balance.totalEarningsXof)
                BalanceStat(label: "Versé", value: earnings.balance.paidOutXof)
                BalanceStat(label: "En attente", value: earnings.balance.pendingPayoutXof)
            }
        }
        .padding(Spacing.lg)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
    }

    private func totalsCard(_ earnings: ProviderEarnings) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Répartition")
                .nHeadline
                .foregroundColor(.textPrimary)
            PriceRow(label: "Brut encaissé", value: earnings.totals.grossXof)
            PriceRow(label: "Commission plateforme", value: earnings.totals.commissionXof)
            PriceRow(label: "Net prestataire", value: earnings.totals.netXof, isTotal: true)
            if earnings.totals.refundedXof > 0 {
                PriceRow(label: "Remboursé", value: earnings.totals.refundedXof)
            }
            Text("\(earnings.paymentCount) paiement(s) confirmé(s)")
                .nCaption1
                .foregroundColor(.textTertiary)
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func payoutResultBanner(_ result: PayoutRequestResult) -> some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            HStack(spacing: Spacing.sm) {
                Image.nSymbol("checkmark.circle.fill", size: 16)
                Text("Décaissement demandé : \(result.amountXof.formattedXOF())")
                    .nFootnote
                    .fontWeight(.medium)
            }
            Text(result.message)
                .nCaption1
            if result.manualProcessingRequired {
                Text("Traitement manuel requis — notre équipe validera votre demande.")
                    .nCaption1
                    .foregroundColor(.warning)
            }
        }
        .foregroundColor(.success)
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.successLight)
        .nClip(CornerRadius.sm)
    }

    private var payoutSheet: some View {
        NavigationStack {
            Form {
                Section {
                    NatchTextField(
                        title: "Montant (FCFA)",
                        text: $viewModel.payoutAmount,
                        placeholder: viewModel.earnings?.balance.availableXof.formattedXOF() ?? "ex. 50000",
                        keyboard: .numberPad
                    )
                } footer: {
                    if let available = viewModel.earnings?.balance.availableXof {
                        Text("Disponible : \(available.formattedXOF())")
                            .font(.nCaption1)
                    }
                }

                if let error = viewModel.payoutError {
                    Section {
                        ErrorBanner(message: error.errorDescription ?? "Erreur")
                    }
                }

                Section {
                    NatchButton(
                        "Demander",
                        isLoading: viewModel.isRequestingPayout,
                        isDisabled: Int(viewModel.payoutAmount) == nil || Int(viewModel.payoutAmount)! <= 0
                    ) {
                        Task { await viewModel.requestPayout() }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Décaissement")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { showPayoutSheet = false }
                }
            }
        }
        .presentationDetents([.medium])
    }
}

struct PayoutRow: View {
    let payout: Payout

    var body: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(payout.amountXof.formattedXOF())
                    .nSubheadline.fontWeight(.semibold).foregroundColor(.textPrimary)
                Text(payout.requestedAt.nDateTimeString)
                    .nCaption1.foregroundColor(.textSecondary)
                if let reason = payout.failureReason, !reason.isEmpty {
                    Text(reason)
                        .nCaption2.foregroundColor(.error)
                }
            }
            Spacer()
            AnyStatusBadge(payout.status)
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}