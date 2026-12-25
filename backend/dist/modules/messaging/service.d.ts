export interface MessageItem {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    messageType: string;
    attachmentUrl?: string | null;
    isRead: boolean;
    createdAt: string;
    sender?: {
        id: string;
        firstName?: string;
        lastName?: string;
        avatarUrl?: string | null;
    };
}
export interface ConversationItem {
    id: string;
    participant1Id: string;
    participant2Id: string;
    providerId?: string | null;
    customerId?: string | null;
    lastMessageAt?: string | null;
    createdAt: string;
    updatedAt: string;
    participants?: Array<{
        id: string;
        firstName?: string;
        lastName?: string;
        avatarUrl?: string | null;
        role: string;
    }>;
    lastMessage?: {
        content: string;
        createdAt: string;
        senderId: string;
    } | null;
    unreadCount: number;
}
export declare function sendMessage(senderId: string, accessToken: string, input: {
    conversationId: string;
    content: string;
    messageType?: string;
    attachmentUrl?: string;
}): Promise<MessageItem>;
export declare function getMessages(userId: string, accessToken: string, input: {
    conversationId: string;
    page: number;
    limit: number;
}): Promise<{
    messages: MessageItem[];
    total: number;
    page: number;
    limit: number;
}>;
export declare function getConversations(userId: string, accessToken: string): Promise<ConversationItem[]>;
export declare function createConversation(userId: string, accessToken: string, input: {
    participantId: string;
    initialMessage: string;
}): Promise<{
    conversationId: string;
    messageId: string;
}>;
export declare function markConversationAsRead(userId: string, conversationId: string, accessToken: string): Promise<void>;
//# sourceMappingURL=service.d.ts.map