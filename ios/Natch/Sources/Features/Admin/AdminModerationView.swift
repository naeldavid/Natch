import SwiftUI

enum AdminModerationSection: String, CaseIterable, Identifiable {
    case services
    case providers

    var id: String { rawValue }

    var title: String {
        switch self {
        case .services: return "Services"
        case .providers: return "Prestataires"
        }
    }
}

/// Moderation hub: service publication decisions and provider verification.
struct AdminModerationView: View {
    @State private var section: AdminModerationSection = .services

    var body: some View {
        VStack(spacing: 0) {
            Picker("Section", selection: $section) {
                ForEach(AdminModerationSection.allCases) { item in
                    Text(item.title).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.sm)

            switch section {
            case .services:
                AdminServicesModerationView()
            case .providers:
                AdminProvidersModerationView()
            }
        }
        .navigationTitle("Modération")
        .background(Color.background.ignoresSafeArea())
    }
}

// MARK: - Services moderation

@MainActor
final class AdminServicesModerationViewModel: ObservableObject {
    @Published var services: [AdminModerationService] = []
    @Published var statusFilter: AdminModerationStatus? = .pendingReview
    @Published var isLoading = false
    @Published var isLoadingMore = false
    @Published var error: APIError?
    @Published var actionError: String?
    @Published var hasMore = false

    private var cursor: String?
    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = true
        error = nil
        actionError = nil
        defer { isLoading = false }
        do {
            let page = try await container.admin.services(
                status: statusFilter?.rawValue,
                cursor: nil,
                limit: 25
            )
            services = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
            if services.isEmpty { hasMore = false }
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, !isLoadingMore, let cursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await container.admin.services(
                status: statusFilter?.rawValue,
                cursor: cursor,
                limit: 25
            )
            services.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            actionError = ((error as? APIError)?.errorDescription) ?? error.localizedDescription
        }
    }

    func moderate(_ service: AdminModerationService, decision: AdminModerationDecision, note: String) async throws {
        try await container.admin.moderateService(
            id: service.id,
            decision: decision,
            note: note.isEmpty ? nil : note
        )
        await load()
    }
}

struct AdminServicesModerationView: View {
    @StateObject private var viewModel: AdminServicesModerationViewModel
    @State private var reasonRequest: AdminReasonRequest?

    private let filters: [(AdminModerationStatus?, String)] = [
        (.pendingReview, "En revue"),
        (.approved, "Approuvés"),
        (.rejected, "Refusés"),
        (.suspended, "Suspendus"),
        (.draft, "Brouillons"),
        (nil, "Tous"),
    ]

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: AdminServicesModerationViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.services.isEmpty {
                LoadingState(label: "Chargement des services…")
            } else if let error = viewModel.error, viewModel.services.isEmpty {
                ErrorState(error: error) {
                    Task { await viewModel.load() }
                }
            } else if viewModel.services.isEmpty {
                VStack(spacing: 0) {
                    filterBar
                    EmptyState(
                        title: "Aucun service",
                        description: "Aucun service ne correspond à ce filtre.",
                        systemImage: "square.stack.3d.up"
                    )
                }
            } else {
                list
            }
        }
        .task {
            if viewModel.services.isEmpty {
                await viewModel.load()
            }
        }
        .sheet(item: $reasonRequest) { request in
            AdminReasonSheet(request: request)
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
                        guard viewModel.statusFilter != filter.0 else { return }
                        viewModel.statusFilter = filter.0
                        Task { await viewModel.load() }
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

                if let actionError = viewModel.actionError {
                    ErrorBanner(message: actionError)
                }
                if let error = viewModel.error {
                    ErrorBanner(message: error.errorDescription ?? "Erreur de chargement")
                }

                ForEach(viewModel.services) { service in
                    serviceCard(service)
                        .onAppear {
                            if service.id == viewModel.services.last?.id {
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

    private func serviceCard(_ service: AdminModerationService) -> some View {
        NatchCard(padding: Spacing.md) {
            VStack(alignment: .leading, spacing: Spacing.sm) {
                HStack(alignment: .top, spacing: Spacing.sm) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(service.titleFr)
                            .nHeadline
                            .foregroundColor(.textPrimary)
                            .lineLimit(2)
                        if let provider = service.provider {
                            Text(provider.businessName)
                                .nFootnote
                                .foregroundColor(.textSecondary)
                        }
                    }
                    Spacer(minLength: Spacing.sm)
                    AnyStatusBadge(service.moderationStatus)
                }

                if !service.descriptionFr.isEmpty {
                    Text(service.descriptionFr)
                        .nCaption1
                        .foregroundColor(.textSecondary)
                        .lineLimit(2)
                }

                HStack(spacing: Spacing.sm) {
                    Text(service.basePriceXof.formattedXOF())
                        .nSubheadline
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                    if let category = service.category {
                        NatchBadge(text: category.nameFr, tone: .neutral)
                    }
                }

                if let note = service.moderationNote, !note.isEmpty {
                    Text("Note : \(note)")
                        .nCaption1
                        .foregroundColor(.textSecondary)
                }

                HStack(spacing: Spacing.sm) {
                    Spacer()
                    if service.moderationStatus != .approved {
                        Button("Approuver") {
                            presentAction(service, decision: .approved)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.brand)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))
                    }
                    if service.moderationStatus == .pendingReview {
                        Button("Refuser") {
                            presentAction(service, decision: .rejected)
                        }
                        .buttonStyle(.bordered)
                        .tint(.error)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))
                    }
                    if service.moderationStatus == .approved {
                        Button("Suspendre") {
                            presentAction(service, decision: .suspended)
                        }
                        .buttonStyle(.bordered)
                        .tint(.error)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))
                    }
                }
            }
        }
    }

    private func presentAction(_ service: AdminModerationService, decision: AdminModerationDecision) {
        let title: String
        let message: String
        let placeholder: String
        let confirmTitle: String
        let requiresReason: Bool
        let isDestructive: Bool

        switch decision {
        case .approved:
            title = "Approuver le service"
            message = "« \(service.titleFr) » sera publié dans le catalogue."
            placeholder = "Note pour le prestataire (optionnel)"
            confirmTitle = "Approuver"
            requiresReason = false
            isDestructive = false
        case .rejected:
            title = "Refuser le service"
            message = "« \(service.titleFr) » sera refusé. Le prestataire recevra le motif."
            placeholder = "Motif du refus"
            confirmTitle = "Refuser"
            requiresReason = true
            isDestructive = true
        case .suspended:
            title = "Suspendre le service"
            message = "« \(service.titleFr) » ne sera plus visible dans le catalogue."
            placeholder = "Motif de la suspension"
            confirmTitle = "Suspendre"
            requiresReason = true
            isDestructive = true
        }

        reasonRequest = AdminReasonRequest(
            title: title,
            message: message,
            placeholder: placeholder,
            confirmTitle: confirmTitle,
            requiresReason: requiresReason,
            isDestructive: isDestructive,
            action: { note in
                try await viewModel.moderate(service, decision: decision, note: note)
            }
        )
    }
}

// MARK: - Provider verification

@MainActor
final class AdminProvidersModerationViewModel: ObservableObject {
    @Published var providers: [AdminProviderRow] = []
    @Published var statusFilter: VerificationStatus? = .pendingVerification
    @Published var searchText = ""
    @Published var isLoading = false
    @Published var isLoadingMore = false
    @Published var error: APIError?
    @Published var actionError: String?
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
        actionError = nil
        defer { isLoading = false }
        do {
            let page = try await container.admin.providers(
                status: statusFilter?.rawValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: nil,
                limit: 25
            )
            providers = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
            if providers.isEmpty { hasMore = false }
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, !isLoadingMore, let cursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await container.admin.providers(
                status: statusFilter?.rawValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: cursor,
                limit: 25
            )
            providers.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            actionError = ((error as? APIError)?.errorDescription) ?? error.localizedDescription
        }
    }

    func decide(_ provider: AdminProviderRow, decision: AdminVerificationDecision, reason: String) async throws {
        try await container.admin.decideProviderVerification(
            id: provider.id,
            decision: decision,
            reason: reason.isEmpty ? nil : reason
        )
        await load()
    }
}

struct AdminProvidersModerationView: View {
    @StateObject private var viewModel: AdminProvidersModerationViewModel
    @State private var reasonRequest: AdminReasonRequest?

    private let filters: [(VerificationStatus?, String)] = [
        (.pendingVerification, "En attente"),
        (.verified, "Vérifiés"),
        (.unverified, "Non vérifiés"),
        (.suspended, "Suspendus"),
        (nil, "Tous"),
    ]

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: AdminProvidersModerationViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.providers.isEmpty {
                LoadingState(label: "Chargement des prestataires…")
            } else if let error = viewModel.error, viewModel.providers.isEmpty {
                ErrorState(error: error) {
                    Task { await viewModel.load() }
                }
            } else if viewModel.providers.isEmpty {
                VStack(spacing: 0) {
                    filterBar
                    EmptyState(
                        title: "Aucun prestataire",
                        description: "Aucune demande ne correspond à ce filtre.",
                        systemImage: "briefcase"
                    )
                }
            } else {
                list
            }
        }
        .searchable(
            text: $viewModel.searchText,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: "Rechercher un prestataire…"
        )
        .task(id: viewModel.queryKey) {
            do {
                try await Task.sleep(for: .milliseconds(300))
            } catch {
                return
            }
            await viewModel.load()
        }
        .sheet(item: $reasonRequest) { request in
            AdminReasonSheet(request: request)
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

                if let actionError = viewModel.actionError {
                    ErrorBanner(message: actionError)
                }
                if let error = viewModel.error {
                    ErrorBanner(message: error.errorDescription ?? "Erreur de chargement")
                }

                ForEach(viewModel.providers) { provider in
                    providerCard(provider)
                        .onAppear {
                            if provider.id == viewModel.providers.last?.id {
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

    private func providerCard(_ provider: AdminProviderRow) -> some View {
        NatchCard(padding: Spacing.md) {
            VStack(alignment: .leading, spacing: Spacing.sm) {
                HStack(alignment: .top, spacing: Spacing.sm) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(provider.businessName)
                            .nHeadline
                            .foregroundColor(.textPrimary)
                        if !provider.contactName.isEmpty {
                            Text(provider.contactName)
                                .nFootnote
                                .foregroundColor(.textSecondary)
                        }
                        if let email = provider.email, !email.isEmpty {
                            Text(email)
                                .nCaption1
                                .foregroundColor(.textSecondary)
                        }
                    }
                    Spacer(minLength: Spacing.sm)
                    AnyStatusBadge(provider.verificationStatus)
                }

                HStack(spacing: Spacing.md) {
                    if let city = provider.city, !city.isEmpty {
                        Label(city, systemImage: "mappin.and.ellipse")
                            .nCaption1
                            .foregroundColor(.textSecondary)
                    }
                    if provider.totalReviews > 0 {
                        Label(String(format: "%.1f (%d avis)", provider.averageRating, provider.totalReviews), systemImage: "star.fill")
                            .nCaption1
                            .foregroundColor(.textSecondary)
                    }
                }

                if let reason = provider.rejectionReason, !reason.isEmpty {
                    Text("Motif : \(reason)")
                        .nCaption1
                        .foregroundColor(.textSecondary)
                }

                HStack(spacing: Spacing.sm) {
                    Spacer()
                    if provider.verificationStatus == .pendingVerification {
                        Button("Approuver") {
                            presentDecision(provider, decision: .approve)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.brand)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))

                        Button("Refuser") {
                            presentDecision(provider, decision: .reject)
                        }
                        .buttonStyle(.bordered)
                        .tint(.error)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))
                    } else if provider.verificationStatus == .verified {
                        Button("Suspendre") {
                            presentDecision(provider, decision: .suspend)
                        }
                        .buttonStyle(.bordered)
                        .tint(.error)
                        .controlSize(.small)
                        .font(.nFootnote.weight(.semibold))
                    }
                }
            }
        }
    }

    private func presentDecision(_ provider: AdminProviderRow, decision: AdminVerificationDecision) {
        let title: String
        let message: String
        let placeholder: String
        let confirmTitle: String
        let requiresReason: Bool
        let isDestructive: Bool

        switch decision {
        case .approve:
            title = "Approuver le prestataire"
            message = "« \(provider.businessName) » pourra publier et vendre ses services."
            placeholder = "Note (optionnel)"
            confirmTitle = "Approuver"
            requiresReason = false
            isDestructive = false
        case .reject:
            title = "Refuser la vérification"
            message = "« \(provider.businessName) » devra soumettre un nouveau dossier. Le motif lui sera communiqué."
            placeholder = "Motif du refus"
            confirmTitle = "Refuser"
            requiresReason = true
            isDestructive = true
        case .suspend:
            title = "Suspendre le prestataire"
            message = "« \(provider.businessName) » ne pourra plus exercer sur Natch."
            placeholder = "Motif de la suspension"
            confirmTitle = "Suspendre"
            requiresReason = true
            isDestructive = true
        }

        reasonRequest = AdminReasonRequest(
            title: title,
            message: message,
            placeholder: placeholder,
            confirmTitle: confirmTitle,
            requiresReason: requiresReason,
            isDestructive: isDestructive,
            action: { reason in
                try await viewModel.decide(provider, decision: decision, reason: reason)
            }
        )
    }
}
