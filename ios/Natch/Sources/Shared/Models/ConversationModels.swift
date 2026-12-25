import Foundation

/// Conversation model
struct Conversation: Codable, Identifiable, Equatable {
    let id: String
    let bookingId: String?
    let subject: String?
    let createdAt: Date
    let updatedAt: Date
    
    // Relations
    let participants: [ConversationParticipant]?
    let lastMessage: Message?
    let unreadCount: Int
}

struct ConversationParticipant: Codable, Identifiable, Equatable {
    let id: String
    let conversationId: String
    let userId: String
    let joinedAt: Date
    let leftAt: Date?
    let isMuted: Bool
    let unreadCount: Int
    
    // Relations
    let user: UserSummary?
}

struct UserSummary: Codable, Identifiable, Equatable {
    let id: String
    let email: String
    let profile: UserProfileSummary?
}

struct UserProfileSummary: Codable, Equatable {
    let firstName: String
    let lastName: String
    let avatarUrl: String?
    
    var fullName: String {
        "\(firstName) \(lastName)"
    }
}

/// Message model
struct Message: Codable, Identifiable, Equatable {
    let id: String
    let conversationId: String
    let senderId: String
    let messageType: MessageType
    let content: String?
    let imageUrl: String?
    let replyToMessageId: String?
    let isRead: Bool
    let readAt: Date?
    let isSystem: Bool
    let systemEventType: String?
    let createdAt: Date
    let updatedAt: Date
    
    enum MessageType: String, Codable, CaseIterable {
        case text = "text"
        case image = "image"
        case system = "system"
        case bookingUpdate = "booking_update"
        
        var displayName: String {
            switch self {
            case .text: return "Texte"
            case .image: return "Image"
            case .system: return "Système"
            case .bookingUpdate: return "Mise à jour réservation"
            }
        }
    }
    
    var imageURL: URL? {
        guard let urlString = imageUrl else { return nil }
        return URL(string: urlString)
    }
}

/// Send message request
struct SendMessageRequest: Codable {
    let content: String
    let messageType: Message.MessageType
    let replyToMessageId: String?
}

/// Send image message (multipart)
struct SendImageMessageRequest {
    let conversationId: String
    let imageData: Data
    let fileName: String
    let mimeType: String
    let replyToMessageId: String?
}

/// Mark conversation as read
struct MarkAsReadRequest: Codable {
    let conversationId: String
}

/// Typing indicator
struct TypingIndicator: Codable {
    let conversationId: String
    let userId: String
    let isTyping: Bool
}

/// Push notification payload
struct PushNotificationPayload: Codable {
    let type: NotificationType
    let title: String
    let body: String
    let data: [String: String]
    let badge: Int?
    let sound: String?
}

enum NotificationType: String, Codable, CaseIterable {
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
}

/// App notification model
struct AppNotification: Identifiable, Codable {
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