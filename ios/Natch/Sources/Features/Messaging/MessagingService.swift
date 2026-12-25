import Foundation
import Supabase

/// Messaging service with real-time support
@MainActor
final class MessagingService: ObservableObject {
    @Published private(set) var conversations: [Conversation] = []
    @Published private(set) var currentConversation: Conversation?
    @Published private(set) var messages: [Message] = []
    @Published private(set) var isTyping = false
    @Published private(set) var unreadCount = 0
    
    @Published var isLoading = false
    @Published var errorMessage: String?
    
    private let apiClient: APIClient
    private let supabaseClient: SupabaseClient
    private var realtimeChannel: RealtimeChannel?
    
    init(apiClient: APIClient, supabaseClient: SupabaseClient) {
        self.apiClient = apiClient
        self.supabaseClient = supabaseClient
    }
    
    // MARK: - Conversations
    
    func loadConversations() async {
        isLoading = true
        errorMessage = nil
        
        do {
            let response: PaginatedResponse<Conversation> = try await apiClient.request(
                .get("/conversations"),
                responseType: PaginatedResponse<Conversation>.self
            )
            self.conversations = response.data
            updateUnreadCount()
        } catch {
            self.errorMessage = error.localizedDescription
        }
        
        isLoading = false
    }
    
    func getConversation(_ conversationId: String) async throws -> Conversation {
        // Check local first
        if let local = conversations.first(where: { $0.id == conversationId }) {
            return local
        }
        
        // Fetch from API (would need endpoint)
        return try await apiClient.request(
            .get("/conversations/\(conversationId)"),
            responseType: Conversation.self
        )
    }
    
    func createConversation(bookingId: String?) async throws -> Conversation {
        let body: [String: Any] = bookingId != nil ? ["booking_id": bookingId!] : [:]
        return try await apiClient.request(
            .post("/conversations", body: body),
            responseType: Conversation.self
        )
    }
    
    // MARK: - Messages
    
    func loadMessages(for conversationId: String, cursor: String? = nil) async {
        var params = [URLQueryItem]()
        if let cursor = cursor {
            params.append(URLQueryItem(name: "cursor", value: cursor))
        }
        params.append(URLQueryItem(name: "limit", value: "50"))
        
        do {
            let response: PaginatedResponse<Message> = try await apiClient.request(
                .get("/conversations/\(conversationId)/messages", query: params),
                responseType: PaginatedResponse<Message>.self
            )
            
            if cursor == nil {
                self.messages = response.data.reversed() // Newest first from API
            } else {
                self.messages = response.data.reversed() + self.messages
            }
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }
    
    func sendMessage(_ conversationId: String, _ request: SendMessageRequest) async throws -> Message {
        return try await apiClient.request(
            .post("/conversations/\(conversationId)/messages", body: try request.asDictionary()),
            responseType: Message.self
        )
    }
    
    func sendImageMessage(_ request: SendImageMessageRequest) async throws -> Message {
        let file = UploadFile(
            fieldName: "file",
            fileName: request.fileName,
            mimeType: request.mimeType,
            data: request.imageData
        )
        
        let endpoint = Endpoint(
            path: "/conversations/\(request.conversationId)/messages/image",
            method: "POST",
            body: ["reply_to_message_id": request.replyToMessageId ?? ""],
            requiresAuth: true
        )
        endpoint.files = [file]
        
        return try await apiClient.uploadRequest(endpoint, files: [file], responseType: Message.self)
    }
    
    func markAsRead(_ conversationId: String) async {
        do {
            try await apiClient.requestVoid(
                .patch("/conversations/\(conversationId)/read", body: [:])
            )
            
            // Update local state
            if let index = conversations.firstIndex(where: { $0.id == conversationId }) {
                conversations[index] = Conversation(
                    id: conversations[index].id,
                    bookingId: conversations[index].bookingId,
                    subject: conversations[index].subject,
                    createdAt: conversations[index].createdAt,
                    updatedAt: conversations[index].updatedAt,
                    participants: conversations[index].participants,
                    lastMessage: conversations[index].lastMessage,
                    unreadCount: 0
                )
            }
            updateUnreadCount()
        } catch {
            // Silently fail
        }
    }
    
    // MARK: - Real-time
    
    func subscribeToConversation(_ conversationId: String) {
        realtimeChannel = supabaseClient
            .channel("conversation:\(conversationId)")
            .on(
                event: .insert,
                schema: "public",
                table: "messages",
                filter: .eq("conversation_id", value: conversationId)
            ) { [weak self] payload in
                Task { @MainActor in
                    if let message = try? payload.newRecord(as: Message.self) {
                        self?.handleNewMessage(message)
                    }
                }
            }
            .subscribe()
    }
    
    func unsubscribe() {
        if let channel = realtimeChannel {
            supabaseClient.removeChannel(channel)
            realtimeChannel = nil
        }
    }
    
    private func handleNewMessage(_ message: Message) {
        // Add to current conversation if matches
        if currentConversation?.id == message.conversationId {
            messages.append(message)
        }
        
        // Update conversation list
        if let index = conversations.firstIndex(where: { $0.id == message.conversationId }) {
            var conv = conversations[index]
            conv = Conversation(
                id: conv.id,
                bookingId: conv.bookingId,
                subject: conv.subject,
                createdAt: conv.createdAt,
                updatedAt: message.createdAt,
                participants: conv.participants,
                lastMessage: message,
                unreadCount: conv.unreadCount + 1
            )
            conversations[index] = conv
            // Move to top
            conversations.move(fromOffsets: IndexSet(integer: index), toOffset: 0)
        }
        
        updateUnreadCount()
    }
    
    func sendTypingIndicator(_ conversationId: String, isTyping: Bool) {
        let indicator = TypingIndicator(
            conversationId: conversationId,
            userId: "", // Would be current user ID
            isTyping: isTyping
        )
        
        // Send via realtime channel
        realtimeChannel?.send(
            event: "typing",
            payload: try? JSONEncoder.apiEncoder.encode(indicator)
        )
    }
    
    private func updateUnreadCount() {
        unreadCount = conversations.reduce(0) { $0 + $1.unreadCount }
    }
}