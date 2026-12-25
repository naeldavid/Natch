import SwiftUI

/// In-app notification banner
struct NotificationBanner: View {
    let notification: AppNotification
    let onDismiss: () -> Void
    let onTap: (() -> Void)?
    
    @State private var isVisible = false
    @State private var dragOffset: CGFloat = 0
    
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: Spacing.md) {
                // Icon
                Image.system(notification.type.icon, size: IconSize.lg)
                    .foregroundColor(notification.type.color)
                    .frame(width: 40, height: 40)
                    .background(notification.type.color.opacity(0.1))
                    .clipShape(Circle())
                
                // Content
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text(notification.title)
                        .font(.nSubheadline)
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                        .lineLimit(1)
                    
                    Text(notification.body)
                        .font(.nFootnote)
                        .foregroundColor(.textSecondary)
                        .lineLimit(2)
                    
                    if let timeAgo = notification.timeAgo {
                        Text(timeAgo)
                            .font(.nCaption2)
                            .foregroundColor(.textTertiary)
                    }
                }
                
                Spacer()
                
                // Dismiss
                Button(action: { dismissWithAnimation() }) {
                    Image.system(AppIcon.xmark, size: IconSize.md)
                        .foregroundColor(.textTertiary)
                }
                .buttonStyle(PlainButtonStyle())
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
            .elevation3()
            .shadow(color: notification.type.color.opacity(0.2), radius: 8, x: 0, y: 4)
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.top, Spacing.md)
        .offset(y: isVisible ? 0 : -100)
        .offset(y: dragOffset)
        .animation(.spring(response: 0.4, dampingFraction: 0.8), value: isVisible)
        .animation(.spring(response: 0.3, dampingFraction: 0.7), value: dragOffset)
        .gesture(
            DragGesture()
                .onChanged { value in
                    if value.translation.height < 0 {
                        dragOffset = value.translation.height
                    }
                }
                .onEnded { value in
                    if value.translation.height < -50 || value.predictedEndTranslation.height < -100 {
                        dismissWithAnimation()
                    } else {
                        dragOffset = 0
                    }
                }
        )
        .onAppear {
            withAnimation(.spring(response: 0.4, dampingFraction: 0.8).delay(0.1)) {
                isVisible = true
            }
            
            // Auto dismiss after 5 seconds
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) {
                if isVisible {
                    dismissWithAnimation()
                }
            }
        }
        .onTapGesture {
            onTap?()
            dismissWithAnimation()
        }
    }
    
    private func dismissWithAnimation() {
        withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) {
            isVisible = false
            dragOffset = -100
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
            onDismiss()
        }
    }
}

/// Notification center item
struct NotificationItem: View {
    let notification: AppNotification
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: Spacing.md) {
                // Icon
                Image.system(notification.type.icon, size: IconSize.lg)
                    .foregroundColor(notification.type.color)
                    .frame(width: 44, height: 44)
                    .background(notification.type.color.opacity(0.1))
                    .clipShape(Circle())
                
                // Content
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    HStack {
                        Text(notification.title)
                            .font(.nSubheadline)
                            .fontWeight(.semibold)
                            .foregroundColor(.textPrimary)
                            .lineLimit(1)
                        
                        Spacer()
                        
                        if let timeAgo = notification.timeAgo {
                            Text(timeAgo)
                                .font(.nCaption2)
                                .foregroundColor(.textTertiary)
                        }
                    }
                    
                    Text(notification.body)
                        .font(.nFootnote)
                        .foregroundColor(.textSecondary)
                        .lineLimit(2)
                }
                
                // Unread indicator
                if !notification.isRead {
                    Circle()
                        .fill(Color.primary)
                        .frame(width: 8, height: 8)
                }
                
                Image.system(AppIcon.chevronRight, size: IconSize.sm)
                    .foregroundColor(.textTertiary)
            }
            .padding(.vertical, Spacing.sm)
            .background(notification.isRead ? Color.surface : Color.primaryLight)
        }
        .buttonStyle(PlainButtonStyle())
    }
}

/// Notification type
enum NotificationType: String, CaseIterable {
    case bookingRequest = "booking_request"
    case bookingConfirmed = "booking_confirmed"
    case bookingCancelled = "booking_cancelled"
    case bookingCompleted = "booking_completed"
    case paymentReceived = "payment_received"
    case payoutInitiated = "payout_initiated"
    case payoutCompleted = "payout_completed"
    case payoutFailed = "payout_failed"
    case newMessage = "new_message"
    case newReview = "new_review"
    case verificationUpdate = "verification_update"
    case systemAnnouncement = "system_announcement"
    
    var icon: String {
        switch self {
        case .bookingRequest: return AppIcon.calendarBadgePlus
        case .bookingConfirmed: return AppIcon.checkmark
        case .bookingCancelled: return AppIcon.cancel
        case .bookingCompleted: return AppIcon.checkmark
        case .paymentReceived: return AppIcon.moneyFill
        case .payoutInitiated: return AppIcon.wallet
        case .payoutCompleted: return AppIcon.moneyFill
        case .payoutFailed: return AppIcon.error
        case .newMessage: return AppIcon.message
        case .newReview: return AppIcon.starFill
        case .verificationUpdate: return AppIcon.verified
        case .systemAnnouncement: return "megaphone.fill"
        }
    }
    
    var color: Color {
        switch self {
        case .bookingRequest: return .accent
        case .bookingConfirmed: return .primary
        case .bookingCancelled: return .error
        case .bookingCompleted: return .success
        case .paymentReceived: return .success
        case .payoutInitiated: return .primary
        case .payoutCompleted: return .success
        case .payoutFailed: return .error
        case .newMessage: return .primary
        case .newReview: return .accent
        case .verificationUpdate: return .success
        case .systemAnnouncement: return .warning
        }
    }
}

/// App notification model
struct AppNotification: Identifiable {
    let id: String
    let type: NotificationType
    let title: String
    let body: String
    let isRead: Bool
    let createdAt: Date
    let data: [String: String]
    
    var timeAgo: String? {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        formatter.locale = Locale(identifier: "fr_FR")
        return formatter.localizedString(for: createdAt, relativeTo: Date())
    }
}

/// Notification center view
struct NotificationCenterView: View {
    @State private var notifications: [AppNotification] = []
    @State private var isLoading = false
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            Group {
                if isLoading {
                    ListSkeleton(count: 5) { NotificationItemSkeleton() }
                } else if notifications.isEmpty {
                    EmptyState.noMessages()
                } else {
                    List {
                        ForEach(notifications) { notification in
                            NotificationItem(notification: notification) {
                                handleTap(notification)
                            }
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(
                                top: Spacing.sm,
                                leading: Spacing.screenPadding,
                                bottom: Spacing.sm,
                                trailing: Spacing.screenPadding
                            ))
                        }
                    }
                    .listStyle(.plain)
                }
            }
            .navigationTitle("Notifications")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
                
                if !notifications.filter({ !$0.isRead }).isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Button("Tout lire") {
                            markAllAsRead()
                        }
                    }
                }
            }
            .task {
                await loadNotifications()
            }
            .refreshable {
                await loadNotifications()
            }
        }
    }
    
    private func handleTap(_ notification: AppNotification) {
        // Handle navigation based on notification type
        // This would navigate to relevant screen
    }
    
    private func markAllAsRead() {
        // Mark all as read
    }
    
    private func loadNotifications() async {
        isLoading = true
        // Load from backend
        // For now, mock data
        try? await Task.sleep(nanoseconds: 500_000_000)
        notifications = mockNotifications()
        isLoading = false
    }
    
    private func mockNotifications() -> [AppNotification] {
        [
            AppNotification(
                id: "1",
                type: .bookingConfirmed,
                title: "Réservation confirmée",
                body: "Votre réservation pour \"Plomberie - Réparation fuite\" est confirmée pour demain 10h",
                isRead: false,
                createdAt: Date().addingTimeInterval(-3600),
                data: ["bookingId": "123"]
            ),
            AppNotification(
                id: "2",
                type: .newMessage,
                title: "Nouveau message",
                body: "Jean Dupont vous a envoyé un message concernant votre réservation",
                isRead: false,
                createdAt: Date().addingTimeInterval(-7200),
                data: ["conversationId": "456"]
            ),
            AppNotification(
                id: "3",
                type: .payoutCompleted,
                title: "Virement effectué",
                body: "45 000 FCFA ont été virés sur votre compte Wave",
                isRead: true,
                createdAt: Date().addingTimeInterval(-86400),
                data: ["payoutId": "789"]
            ),
        ]
    }
}

struct NotificationItemSkeleton: View {
    var body: some View {
        HStack(spacing: Spacing.md) {
            Skeleton(.circle, width: 44, height: 44)
            VStack(alignment: .leading, spacing: Spacing.xs) {
                Skeleton(width: 150, height: 16)
                Skeleton(width: 200, height: 14)
                Skeleton(width: 180, height: 14)
            }
            Spacer()
            Skeleton(.circle, width: 8, height: 8)
            Skeleton(width: 24, height: 24)
        }
        .padding(.vertical, Spacing.sm)
    }
}