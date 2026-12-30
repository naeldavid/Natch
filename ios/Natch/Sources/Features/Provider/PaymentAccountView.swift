import SwiftUI

@MainActor
final class PaymentAccountViewModel: ObservableObject {
    @Published var account: ProviderPaymentAccount?
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    // Form
    @Published var payoutMethod: PayoutMethod = .orangeMoney
    @Published var destination = ""
    @Published var isSaving = false
    @Published var saveError: APIError?
    @Published var didSave = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        guard !hasLoaded else { return }
        isLoading = true
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            account = try await container.providers.paymentAccount()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func save() async {
        guard !destination.nIsBlank else { return }
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        do {
            account = try await container.providers.submitPaymentAccount(
                PaymentAccountInput(payoutMethod: payoutMethod.input, payoutDestination: destination.nTrimmed)
            )
            didSave = true
        } catch {
            saveError = error as? APIError ?? .network(error)
        }
    }
}

struct PaymentAccountView: View {
    @StateObject private var viewModel: PaymentAccountViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: PaymentAccountViewModel(container: container))
    }

    private let methods: [(PayoutMethod, String, String)] = [
        (.orangeMoney, "Orange Money", "Numéro Orange Money du compte à décaisser"),
        (.wave, "Wave", "Numéro Wave associé"),
        (.moovMoney, "Moov Money", "Numéro Moov Money associé"),
        (.bank, "Virement bancaire", "IBAN / numéro de compte"),
    ]

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.account == nil, !viewModel.hasLoaded {
                LoadingState()
            } else if let error = viewModel.error {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else {
                form
            }
        }
        .navigationTitle("Compte de paiement")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
        .onChange(of: viewModel.didSave) { _, saved in
            if saved { viewModel.destination = "" }
        }
    }

    private var form: some View {
        Form {
            if let account = viewModel.account {
                Section("Compte actuel") {
                    LabeledRow(icon: "creditcard", label: "Méthode", value: account.payoutMethod?.displayName ?? "—")
                    LabeledRow(icon: "number", label: "Destination", value: account.payoutDestinationMasked ?? "—")
                    HStack {
                        Text("Statut")
                            .nFootnote.foregroundColor(.textSecondary)
                        Spacer()
                        accountStatusBadge(account.accountStatus)
                    }
                }
            }

            Section("Méthode de décaissement") {
                Picker("Méthode", selection: $viewModel.payoutMethod) {
                    ForEach(methods, id: \.0) { method in
                        Text(method.1).tag(method.0)
                    }
                }
                .pickerStyle(.inline)
                .labelsHidden()

                NatchTextField(
                    title: destinationTitle,
                    text: $viewModel.destination,
                    placeholder: destinationPlaceholder,
                    keyboard: viewModel.payoutMethod == .bank ? .default : .phonePad,
                    autocapitalization: .never
                )
            }

            if let error = viewModel.saveError {
                Section {
                    ErrorBanner(message: error.errorDescription ?? "Erreur")
                }
            }

            Section {
                NatchButton(
                    viewModel.account == nil ? "Enregistrer" : "Mettre à jour",
                    isLoading: viewModel.isSaving,
                    isDisabled: viewModel.destination.nIsBlank
                ) {
                    Task { await viewModel.save() }
                }
            } footer: {
                Text("Vos gains sont décaissés vers ce compte. La destination est masquée dans l'application par mesure de sécurité.")
                    .font(.nCaption1)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.background)
    }

    private func accountStatusBadge(_ status: PaymentAccountStatus?) -> some View {
        switch status {
        case .ready: return NatchBadge(text: "Actif", tone: .success)
        case .pending: return NatchBadge(text: "En attente", tone: .warning)
        case .rejected: return NatchBadge(text: "Rejeté", tone: .error)
        case .suspended: return NatchBadge(text: "Suspendu", tone: .error)
        default: return NatchBadge(text: "Non configuré", tone: .neutral)
        }
    }

    private var destinationTitle: String {
        switch viewModel.payoutMethod {
        case .bank: return "IBAN / numéro de compte"
        default: return "Numéro de téléphone"
        }
    }

    private var destinationPlaceholder: String {
        switch viewModel.payoutMethod {
        case .bank: return "SN12 SN08 …"
        default: return "+221 XX XXX XXX XXX"
        }
    }
}