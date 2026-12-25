import Foundation

/// Notification service
@MainActor
final class NotificationService: ObservableObject {
    @Published private(set) var notifications: [AppNotification] = []
    @Published private(set) var unreadCount = 0
    @Published var isLoading = false
    
    private let apiClient: APIClient
    private let supabaseClient: SupabaseClient
    private var realtimeChannel: RealtimeChannel?
    
    init(apiClient: APIClient, supabaseClient: SupabaseClient) {
        self.apiClient = apiClient
        self.supabaseClient = supabaseClient
    }
    
    func loadNotifications(unreadOnly: Bool = false) async {
        isLoading = true
        
        var params = [URLQueryItem]()
        if unreadOnly {
            params.append(URLQueryItem(name: "unread_only", value: "true"))
        }
        
        do {
            let response: PaginatedResponse<AppNotification> = try await apiClient.request(
                .get("/notifications", query: params),
                responseType: PaginatedResponse<AppNotification>.self
            )
            self.notifications = response.data
            updateUnreadCount()
        } catch {
            // Silently fail
        }
        
        isLoading = false
    }
    
    func markAsRead(_ notificationId: String) async {
        do {
            try await apiClient.requestVoid(.patch("/notifications/\(notificationId)/read"))
            
            if let index = notifications.firstIndex(where: { $0.id == notificationId }) {
                notifications[index] = AppNotification(
                    id: notifications[index].id,
                    type: notifications[index].type,
                    title: notifications[index].title,
                    body: notifications[index].body,
                    isRead: true,
                    createdAt: notifications[index].createdAt,
                    data: notifications[index].data
                )
            }
            updateUnreadCount()
        } catch {
            // Silently fail
        }
    }
    
    func markAllAsRead() async {
        do {
            try await apiClient.requestVoid(.patch("/notifications/read-all"))
            
            notifications = notifications.map { notification in
                AppNotification(
                    id: notification.id,
                    type: notification.type,
                    title: notification.title,
                    body: notification.body,
                    isRead: true,
                    createdAt: notification.createdAt,
                    data: notification.data
                )
            }
            updateUnreadCount()
        } catch {
            // Silently fail
        }
    }
    
    func subscribeToNotifications() {
        realtimeChannel = supabaseClient
            .channel("notifications:user")
            .on(
                event: .insert,
                schema: "public",
                table: "notifications"
            ) { [weak self] payload in
                Task { @MainActor in
                    if let notification = try? payload.newRecord(as: AppNotification.self) {
                        self?.handleNewNotification(notification)
                    }
                }
            }
            .subscribe()
    }
    
    func unsubscribe() {
        realtimeChannel.map { supabaseClient.removeChannel($0) }
        realtimeChannel = nil
    }
    
    private func handleNewNotification(_ notification: AppNotification) {
        notifications.insert(notification, at: 0)
        updateUnreadCount()
    }
    
    private func updateUnreadCount() {
        unreadCount = notifications.filter { !$0.isRead }.count
    }
}