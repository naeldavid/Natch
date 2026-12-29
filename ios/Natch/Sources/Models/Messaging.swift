import Foundation

// MARK: - Messaging

enum MessageType: String, Decodable, Encodable, Equatable, Sendable {
    case text
    case image
    case file
    case system
}

/// The preview of the last message in a conversation.
struct ConversationLastMessage: Decodable, Equatable, Sendable {
    let content: String?
    let messageType: MessageType
    let createdAt: Date
    let senderId: String
}

/// A conversation as returned by `GET /conversations` (mapped server-side).
struct Conversation: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let bookingId: String?
    let otherParticipantId: String
    let lastMessageAt: Date?
    let lastMessage: ConversationLastMessage?
    let unreadCount: Int
    let createdAt: Date
}

/// `GET /conversations` → `{ data: { conversations } }`.
struct ConversationListResponse: Decodable, Sendable {
    let conversations: [Conversation]
}

/// Result of `POST /conversations` (`getOrCreateConversation`).
struct ConversationCreateResult: Decodable, Equatable, Sendable {
    let id: String
    let created: Bool
}

/// `POST /conversations` → `{ data: { conversation } }`.
struct ConversationCreateResponse: Decodable, Sendable {
    let conversation: ConversationCreateResult
}

/// The other participant in a conversation (`GET .../participant`).
struct ConversationParticipant: Decodable, Equatable, Sendable {
    let id: String
    let firstName: String?
    let lastName: String?
    let avatarUrl: String?

    var displayName: String {
        [firstName, lastName].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
    }

    var avatarURL: URL? {
        guard let avatarUrl, !avatarUrl.isEmpty else { return nil }
        return URL(string: avatarUrl)
    }
}

struct ParticipantResponse: Decodable, Sendable {
    let participant: ConversationParticipant?
}

/// A message (raw row, camelCased by the decoder).
struct Message: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let senderId: String
    let content: String?
    let messageType: MessageType
    let attachmentUrl: String?
    let isRead: Bool
    let readAt: Date?
    let createdAt: Date

    var attachmentURL: URL? {
        guard let attachmentUrl, !attachmentUrl.isEmpty else { return nil }
        return URL(string: attachmentUrl)
    }
}

/// `GET /conversations/:id/messages` → `{ data: [Message], meta }`.
typealias MessagePage = Page<Message>

/// `POST /conversations/:id/messages` → `{ data: { message } }`.
struct MessageResponse: Decodable, Sendable {
    let message: Message
}

// MARK: - Requests

struct CreateConversationInput: Encodable, Sendable {
    let otherUserId: String
    let bookingId: String?
}

struct SendMessageInput: Encodable, Sendable {
    let content: String?
    let messageType: MessageType?
    let attachmentUrl: String?

    init(content: String?, messageType: MessageType? = nil, attachmentUrl: String? = nil) {
        self.content = content
        self.messageType = messageType
        self.attachmentUrl = attachmentUrl
    }
}