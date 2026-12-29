import SwiftUI

@MainActor
final class ProviderVerificationViewModel: ObservableObject {
    @Published var profile: ProviderProfile?
    @Published var documents: [VerificationDocument] = []
    @Published var history: [VerificationHistoryEntry] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var isSubmitting = false
    @Published var submitError: APIError?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = profile == nil
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            async let profileResult = container.providers.myProfile()
            async let documentsResult = container.providers.verificationDocuments()
            async let historyResult = container.providers.verificationHistory()
            profile = try await profileResult
            documents = try await documentsResult
            history = try await historyResult
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func submitVerification() async {
        isSubmitting = true
        submitError = nil
        defer { isSubmitting = false }
        do {
            profile = try await container.providers.submitVerification()
            history = try await container.providers.verificationHistory()
        } catch {
            submitError = error as? APIError ?? .network(error)
        }
    }
}

struct ProviderVerificationView: View {
    @StateObject private var viewModel: ProviderVerificationViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: ProviderVerificationViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.profile == nil {
                LoadingState()
            } else if let error = viewModel.error, viewModel.profile == nil {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if let profile = viewModel.profile {
                content(profile)
            }
        }
        .navigationTitle("Vérification")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
    }

    @ViewBuilder
    private func content(_ profile: ProviderProfile) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                statusBanner(profile)

                if let reason = profile.rejectionReason, !reason.isEmpty,
                   profile.verificationStatus == .suspended || profile.verificationStatus == .unverified {
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text("Motif")
                            .nHeadline.foregroundColor(.textPrimary)
                        Text(reason)
                            .nFootnote.foregroundColor(.textSecondary)
                    }
                    .padding(Spacing.md)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.errorLight)
                    .nClip(CornerRadius.md)
                }

                documentsSection

                if !viewModel.history.isEmpty {
                    historySection
                }

                if profile.verificationStatus == .unverified || profile.verificationStatus == .suspended {
                    NatchButton(
                        "Soumettre pour vérification",
                        isLoading: viewModel.isSubmitting,
                        isDisabled: viewModel.documents.isEmpty
                    ) {
                        Task { await viewModel.submitVerification() }
                    }
                    .disabled(viewModel.documents.isEmpty)

                    if viewModel.documents.isEmpty {
                        Text("Ajoutez au moins un document avant de soumettre.")
                            .nCaption1
                            .foregroundColor(.textTertiary)
                    }
                    if let error = viewModel.submitError {
                        ErrorBanner(message: error.errorDescription ?? "Erreur")
                    }
                }

                if profile.verificationStatus == .pendingVerification {
                    Text("Votre dossier est en cours de examen par notre équipe. Vous serez notifié de la décision.")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
            }
            .padding(Spacing.screenPadding)
            .padding(.bottom, Spacing.xxl)
        }
    }

    private func statusBanner(_ profile: ProviderProfile) -> some View {
        HStack(spacing: Spacing.md) {
            Image.nSymbol(bannerSymbol, size: 36)
                .foregroundColor(bannerTone)
            VStack(alignment: .leading, spacing: 2) {
                Text(profile.verificationStatus.displayName)
                    .nTitle3.foregroundColor(.textPrimary)
                Text(bannerSubtitle)
                    .nFootnote.foregroundColor(.textSecondary)
            }
            Spacer()
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private var bannerSymbol: String {
        switch viewModel.profile?.verificationStatus {
        case .verified: return "checkmark.seal.fill"
        case .pendingVerification: return "hourglass"
        case .suspended: return "xmark.seal.fill"
        default: return "seal"
        }
    }

    private var bannerTone: Color {
        switch viewModel.profile?.verificationStatus {
        case .verified: return .success
        case .pendingVerification: return .warning
        case .suspended: return .error
        default: return .textTertiary
        }
    }

    private var bannerSubtitle: String {
        switch viewModel.profile?.verificationStatus {
        case .verified: return "Votre compte est vérifié. Vous pouvez publier et vendre vos services."
        case .pendingVerification: return "Dossier en cours d'examen."
        case .suspended: return "Votre compte est suspendu. Contactez l'assistance."
        default: return "Faites vérifier votre identité pour vendre sur Natch."
        }
    }

    private var documentsSection: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            NatchSectionHeader(title: "Documents (\(viewModel.documents.count))")

            if viewModel.documents.isEmpty {
                Text("Aucun document soumis.")
                    .nFootnote
                    .foregroundColor(.textTertiary)
                    .padding(.vertical, Spacing.sm)
            } else {
                ForEach(viewModel.documents) { document in
                    HStack(spacing: Spacing.md) {
                        Image.nSymbol("doc.text", size: 24)
                            .foregroundColor(.brand)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(document.documentType.displayName)
                                .nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                            Text(document.fileName)
                                .nCaption1.foregroundColor(.textSecondary)
                            if let note = document.reviewNote, !note.isEmpty {
                                Text(note)
                                    .nCaption1.foregroundColor(.warning)
                            }
                        }
                        Spacer()
                        documentStatusBadge(document.status)
                    }
                    .padding(Spacing.md)
                    .background(Color.surface)
                    .nClip(CornerRadius.md)
                }
            }

            Text("La soumission de documents s'effectue via le support Natch : envoyez vos documents (CNI, passeport, registre de commerce) à support@natch.sn ; ils seront rattachés à votre dossier.")
                .nCaption1
                .foregroundColor(.textTertiary)
                .padding(.top, Spacing.xs)
        }
    }

    private func documentStatusBadge(_ status: VerificationDocumentStatus) -> some View {
        switch status {
        case .pending: return NatchBadge(text: "En examen", tone: .warning)
        case .approved: return NatchBadge(text: "Approuvé", tone: .success)
        case .rejected: return NatchBadge(text: "Refusé", tone: .error)
        }
    }

    private var historySection: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            NatchSectionHeader(title: "Historique")
            ForEach(viewModel.history.reversed()) { entry in
                HStack(spacing: Spacing.sm) {
                    Circle()
                        .fill(Color.brand)
                        .frame(width: 8, height: 8)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(entry.toStatus)
                            .nCaption1.fontWeight(.medium).foregroundColor(.textPrimary)
                        if let reason = entry.reason, !reason.isEmpty {
                            Text(reason)
                                .nCaption2.foregroundColor(.textSecondary)
                        }
                    }
                    Spacer()
                    Text(entry.createdAt.nShortDateString)
                        .nCaption2.foregroundColor(.textTertiary)
                }
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}