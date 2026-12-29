import SwiftUI

@MainActor
final class NotificationsViewModel: ObservableObject {
    @Published var notifications: [AppNotification] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var unreadOnly = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = notifications.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            let page = try await container.notifications.list(unreadOnly: unreadOnly)
            notifications = page.data
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func markRead(_ notification: AppNotification) async {
        guard !notification.isRead else { return }
        do {
            try await container.notifications.markRead(notification.id)
            if let index = notifications.firstIndex(where: { $0.id == notification.id }) {
                notifications[index] = AppNotification(
                    id: notification.id,
                    type: notification.type,
                    titleFr: notification.titleFr,
                    bodyFr: notification.bodyFr,
                    data: notification.data,
                    isRead: true,
                    readAt: Date(),
                    createdAt: notification.createdAt
                )
            }
        } catch {
            // Best effort.
        }
    }

    func markAllRead() async {
        do {
            try await container.notifications.markAllRead()
            notifications = notifications.map { notification in
                AppNotification(
                    id: notification.id,
                    type: notification.type,
                    titleFr: notification.titleFr,
                    bodyFr: notification.bodyFr,
                    data: notification.data,
                    isRead: true,
                    readAt: notification.readAt ?? Date(),
                    createdAt: notification.createdAt
                )
            }
        } catch {
            // Best effort.
        }
    }

    var hasUnread: Bool {
        notifications.contains(where: { !$0.isRead })
    }
}

struct NotificationsView: View {
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel = NotificationsViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.notifications.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.notifications.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.notifications.isEmpty {
                EmptyState(
                    title: "Aucune notification",
                    description: "Vous serez notifié des mises à jour de vos réservations et messages.",
                    systemImage: "bell"
                )
            } else {
                list
            }
        }
        .navigationTitle("Notifications")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if viewModel.hasUnread {
                    Button("Tout lire") {
                        Task { await viewModel.markAllRead() }
                    }
                    .nFootnote
                }
            }
        }
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.sm) {
                ForEach(viewModel.notifications) { notification in
                    NotificationRow(notification: notification)
                        .onTapGesture {
                            Task { await viewModel.markRead(notification) }
                            handleNavigation(notification)
                        }
                }
            }
            .padding(Spacing.screenPadding)
        }
    }

    private func handleNavigation(_ notification: AppNotification) {
        if let bookingId = notification.bookingId {
            dismiss()
            router.push(.bookingDetail(bookingId), on: .bookings)
        } else if let conversationId = notification.conversationId {
            dismiss()
            router.push(.conversation(conversationId), on: .messages)
        }
    }
}

struct NotificationRow: View {
    let notification: AppNotification

    var body: some View {
        HStack(alignment: .top, spacing: Spacing.md) {
            ZStack {
                Circle()
                    .fill(tintBackground)
                    .frame(width: 40, height: 40)
                Image.nSymbol(notification.typeMetadata.symbol, size: 18)
                    .foregroundColor(tintForeground)
            }

            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(notification.titleFr)
                        .nSubheadline
                        .fontWeight(notification.isRead ? .regular : .semibold)
                        .foregroundColor(.textPrimary)
                    Spacer()
                    if !notification.isRead {
                        Circle()
                            .fill(Color.brand)
                            .frame(width: 8, height: 8)
                    }
                }
                if let body = notification.bodyFr, !body.isEmpty {
                    Text(body)
                        .nFootnote
                        .foregroundColor(.textSecondary)
                        .lineLimit(3)
                }
                Text(notification.createdAt.nRelativeString)
                    .nCaption2
                    .foregroundColor(.textTertiary)
            }
        }
        .padding(Spacing.md)
        .background(notification.isRead ? Color.surface : Color.brandLight)
        .nClip(CornerRadius.md)
        .accessibilityElement(children: .combine)
    }

    private var tintBackground: Color {
        switch notification.type {
        case "payment_succeeded", "refund_succeeded": return .successLight
        case "refund_initiated": return .infoLight
        case "booking_rejected", "booking_cancelled", "payment_failed", "payout_failed": return .errorLight
        default: return .brandLight
        }
    }

    private var tintForeground: Color {
        switch notification.type {
        case "payment_succeeded", "refund_succeeded": return .success
        case "refund_initiated": return .info
        case "booking_rejected", "booking_cancelled", "payment_failed", "payout_failed": return .error
        default: return .brand
        }
    }
}