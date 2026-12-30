import SwiftUI

// MARK: - View model

enum AdminUserRoleFilter: String, CaseIterable, Identifiable {
    case all
    case customer
    case provider
    case admin

    var id: String { rawValue }

    var title: String {
        switch self {
        case .all: return "Tous"
        case .customer: return "Clients"
        case .provider: return "Prestataires"
        case .admin: return "Admins"
        }
    }

    var apiValue: String? {
        self == .all ? nil : rawValue
    }
}

@MainActor
final class AdminUsersViewModel: ObservableObject {
    @Published var users: [AdminUserRow] = []
    @Published var roleFilter: AdminUserRoleFilter = .all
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
        "\(roleFilter.rawValue)|\(searchText)"
    }

    func load() async {
        isLoading = true
        error = nil
        actionError = nil
        defer { isLoading = false }
        do {
            let page = try await container.admin.users(
                role: roleFilter.apiValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: nil,
                limit: 25
            )
            users = page.data
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
            if users.isEmpty { hasMore = false }
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, !isLoadingMore, let cursor else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await container.admin.users(
                role: roleFilter.apiValue,
                query: searchText.nTrimmed.isEmpty ? nil : searchText.nTrimmed,
                cursor: cursor,
                limit: 25
            )
            users.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            actionError = ((error as? APIError)?.errorDescription) ?? error.localizedDescription
        }
    }

    func suspend(_ user: AdminUserRow, reason: String) async throws {
        try await container.admin.suspendUser(id: user.id, reason: reason)
        await load()
    }

    func reactivate(_ user: AdminUserRow) async {
        actionError = nil
        do {
            try await container.admin.reactivateUser(id: user.id)
            await load()
        } catch {
            actionError = ((error as? APIError)?.errorDescription) ?? error.localizedDescription
        }
    }
}

// MARK: - View

struct AdminUsersView: View {
    @StateObject private var viewModel: AdminUsersViewModel
    @State private var reasonRequest: AdminReasonRequest?

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: AdminUsersViewModel(container: container))
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker("Rôle", selection: $viewModel.roleFilter) {
                ForEach(AdminUserRoleFilter.allCases) { filter in
                    Text(filter.title).tag(filter)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.sm)

            content
        }
        .navigationTitle("Utilisateurs")
        .searchable(
            text: $viewModel.searchText,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: "Rechercher par email…"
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
        .sheet(item: $reasonRequest) { request in
            AdminReasonSheet(request: request)
        }
    }

    @ViewBuilder
    private var content: some View {
        if viewModel.isLoading, viewModel.users.isEmpty {
            LoadingState(label: "Chargement des utilisateurs…")
        } else if let error = viewModel.error, viewModel.users.isEmpty {
            ErrorState(error: error) {
                Task { await viewModel.load() }
            }
        } else if viewModel.users.isEmpty {
            EmptyState(
                title: "Aucun utilisateur",
                description: "Aucun compte ne correspond à cette recherche.",
                systemImage: "person.2"
            )
        } else {
            list
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                if let actionError = viewModel.actionError {
                    ErrorBanner(message: actionError)
                }
                if let error = viewModel.error {
                    ErrorBanner(message: error.errorDescription ?? "Erreur de chargement")
                }

                ForEach(viewModel.users) { user in
                    userRow(user)
                        .onAppear {
                            if user.id == viewModel.users.last?.id {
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

    private func userRow(_ user: AdminUserRow) -> some View {
        NatchCard(padding: Spacing.md) {
            VStack(alignment: .leading, spacing: Spacing.sm) {
                HStack(alignment: .top, spacing: Spacing.md) {
                    NatchAvatar(
                        imageURL: user.avatarUrl.flatMap { URL(string: $0) },
                        initials: user.initials,
                        size: 44
                    )

                    VStack(alignment: .leading, spacing: 3) {
                        Text(user.displayName)
                            .nHeadline
                            .foregroundColor(.textPrimary)
                            .lineLimit(1)
                        Text(user.email)
                            .nFootnote
                            .foregroundColor(.textSecondary)
                            .lineLimit(1)
                        HStack(spacing: Spacing.xs) {
                            NatchBadge(text: user.roleDisplayName, tone: user.isAdmin ? .brand : .neutral)
                            statusBadge(for: user)
                        }
                        if !user.isActive, let reason = user.suspendedReason, !reason.isEmpty {
                            Text("Motif : \(reason)")
                                .nCaption1
                                .foregroundColor(.textSecondary)
                        }
                    }

                    Spacer(minLength: 0)
                }

                if !user.isAdmin && !user.isDeleted {
                    HStack(spacing: Spacing.sm) {
                        Spacer()
                        if user.isActive {
                            Button("Suspendre") {
                                presentSuspend(user)
                            }
                            .buttonStyle(.bordered)
                            .tint(.error)
                            .controlSize(.small)
                            .font(.nFootnote.weight(.semibold))
                        } else {
                            Button("Réactiver") {
                                Task { await viewModel.reactivate(user) }
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(.brand)
                            .controlSize(.small)
                            .font(.nFootnote.weight(.semibold))
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func statusBadge(for user: AdminUserRow) -> some View {
        if user.isDeleted {
            NatchBadge(text: "Supprimé", tone: .neutral)
        } else if user.isActive {
            NatchBadge(text: "Actif", tone: .success)
        } else {
            NatchBadge(text: "Suspendu", tone: .error)
        }
    }

    private func presentSuspend(_ user: AdminUserRow) {
        reasonRequest = AdminReasonRequest(
            title: "Suspendre le compte",
            message: "Le compte \(user.email) ne pourra plus se connecter. Vous pourrez le réactiver à tout moment.",
            placeholder: "Motif de la suspension",
            confirmTitle: "Suspendre",
            requiresReason: true,
            isDestructive: true,
            action: { reason in
                try await viewModel.suspend(user, reason: reason)
            }
        )
    }
}
