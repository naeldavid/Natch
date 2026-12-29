import Foundation

// MARK: - Notification

/// An in-app notification (raw row, camelCased by the decoder).
///
/// `type` is kept as a raw String (not an enum) so an unknown/future backend
/// type never breaks decoding; the UI maps known types to icons/colors and
/// falls back gracefully.
struct AppNotification: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let type: String
    let titleFr: String
    let bodyFr: String?
    let data: [String: String]?
    let isRead: Bool
    let readAt: Date?
    let createdAt: Date

    /// Convenience accessors for navigation payloads.
    var bookingId: String? { data?["booking_id"] }
    var conversationId: String? { data?["conversation_id"] }
    var payoutId: String? { data?["payout_id"] }
    var providerId: String? { data?["provider_id"] }
    var serviceId: String? { data?["service_id"] }
}

/// `GET /notifications` → `{ data: [AppNotification], meta }`.
typealias NotificationPage = Page<AppNotification>

struct UnreadCountResponse: Decodable, Sendable {
    let count: Int
}

struct MarkAllReadResponse: Decodable, Sendable {
    let updated: Int
}

/// Body for `POST /notifications/push-token`.
struct PushTokenInput: Encodable, Sendable {
    let token: String
    let platform: String
}

// MARK: - Notification type metadata

extension AppNotification {
    /// A short human label + SF Symbol for known notification types.
    var typeMetadata: (label: String, symbol: String) {
        switch type {
        case "booking_requested": return ("Nouvelle demande", "calendar.badge.plus")
        case "booking_accepted": return ("Réservation acceptée", "checkmark.circle")
        case "booking_rejected": return ("Réservation refusée", "xmark.circle")
        case "booking_confirmed": return ("Réservation confirmée", "checkmark.seal")
        case "booking_cancelled": return ("Réservation annulée", "xmark.circle")
        case "booking_completed": return ("Prestation terminée", "flag.checkered")
        case "payment_succeeded": return ("Paiement confirmé", "creditcard")
        case "payment_failed": return ("Paiement échoué", "exclamationmark.triangle")
        case "refund_initiated": return ("Remboursement initié", "arrow.triangle.2.circlepath")
        case "refund_succeeded": return ("Remboursement effectué", "arrow.uturn.backward")
        case "payout_initiated": return ("Décaissement demandé", "banknote")
        case "payout_settled": return ("Décaissement effectué", "banknote")
        case "payout_failed": return ("Décaissement échoué", "exclamationmark.triangle")
        case "new_message": return ("Nouveau message", "message")
        case "review_received": return ("Nouvel avis", "star")
        case "verification_update": return ("Vérification", "checkmark.shield")
        case "account": return ("Compte", "person.circle")
        default: return ("Notification", "bell")
        }
    }
}