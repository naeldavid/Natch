export interface NotificationItem {
    id: string;
    userId: string;
    type: string;
    titleFr: string;
    bodyFr?: string | null;
    data?: Record<string, unknown> | null;
    isRead: boolean;
    createdAt: string;
    readAt?: string | null;
}
export declare function getNotifications(userId: string, accessToken: string, input: {
    page: number;
    limit: number;
    unreadOnly?: boolean;
}): Promise<{
    notifications: NotificationItem[];
    total: number;
    page: number;
    limit: number;
}>;
export declare function markNotificationAsRead(userId: string, notificationId: string, accessToken: string): Promise<void>;
export declare function markAllNotificationsAsRead(userId: string, accessToken: string): Promise<void>;
export declare function getUnreadCount(userId: string, accessToken: string): Promise<{
    count: number;
}>;
export declare function createNotification(userId: string, input: {
    type: string;
    titleFr: string;
    bodyFr?: string;
    data?: Record<string, unknown>;
}): Promise<void>;
//# sourceMappingURL=service.d.ts.map