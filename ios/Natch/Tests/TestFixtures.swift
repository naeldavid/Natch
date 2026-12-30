import Foundation

/// Realistic backend JSON fixtures shared across test files. Shapes were
/// verified against `backend/src/modules/*` route handlers.
enum Fixtures {
    static let userJSON = #"""
    {
      "id": "user-1",
      "email": "awa@example.sn",
      "role": "customer",
      "email_verified": true,
      "phone_verified": false,
      "first_name": "Awa",
      "last_name": "Diallo",
      "avatar_url": null,
      "phone": "+221701234567",
      "is_provider": false
    }
    """#

    static let providerUserJSON = #"""
    {
      "id": "user-2",
      "email": "pro@example.sn",
      "role": "provider",
      "email_verified": true,
      "phone_verified": true,
      "first_name": "Modou",
      "last_name": "Sarr",
      "avatar_url": "https://cdn.natch.sn/avatars/modou.jpg",
      "phone": "+221770000000",
      "is_provider": true
    }
    """#

    static let categoryJSON = #"""
    {
      "id": "cat-1",
      "parent_id": null,
      "name_fr": "Ménage",
      "slug": "menage",
      "description_fr": "Services de nettoyage",
      "icon": "sparkles",
      "image_url": null,
      "sort_order": 1,
      "children": null,
      "service_count": 12
    }
    """#

    static let serviceListItemJSON = #"""
    {
      "id": "svc-1",
      "title_fr": "Ménage professionnel",
      "description_fr": "Nettoyage complet",
      "pricing_model": "fixed",
      "base_price_xof": 25000,
      "currency": "XOF",
      "estimated_duration_minutes": 120,
      "is_featured": true,
      "view_count": 42,
      "primary_image": "https://cdn.natch.sn/img/1.jpg",
      "category": { "id": "cat-1", "name_fr": "Ménage", "slug": "menage" },
      "provider": {
        "id": "prov-1",
        "business_name": "Awa Services",
        "city": "Dakar",
        "avatar_url": null,
        "verification_status": "verified",
        "average_rating": 4.7,
        "total_reviews": 23
      },
      "created_at": "2026-01-15T10:30:00.000Z"
    }
    """#

    static let serviceDetailJSON = #"""
    {
      "id": "svc-1",
      "provider_id": "prov-1",
      "category_id": "cat-1",
      "title_fr": "Ménage professionnel",
      "description_fr": "Nettoyage complet",
      "pricing_model": "starting_from",
      "base_price_xof": 25000,
      "currency": "XOF",
      "estimated_duration_minutes": 120,
      "moderation_status": "approved",
      "is_active": true,
      "is_featured": true,
      "view_count": 42,
      "created_at": "2026-01-15T10:30:00.000Z",
      "images": [
        { "id": "img-1", "image_url": "https://cdn.natch.sn/img/1.jpg", "alt_text_fr": null, "is_primary": true, "display_order": 0 },
        { "id": "img-2", "image_url": "https://cdn.natch.sn/img/2.jpg", "alt_text_fr": null, "is_primary": false, "display_order": 1 }
      ],
      "category": { "id": "cat-1", "name_fr": "Ménage", "slug": "menage" },
      "packages": [
        { "id": "pkg-1", "name_fr": "Standard", "description_fr": null, "price_xof": 25000, "duration_minutes": 120, "is_active": true, "display_order": 0 }
      ],
      "add_ons": [
        { "id": "ao-1", "name_fr": "Repassage", "description_fr": null, "price_xof": 5000, "is_active": true, "display_order": 0 }
      ],
      "locations": [
        { "id": "loc-1", "location_type": "provider_travels", "address_line_1": null, "city": "Dakar", "region": null, "travel_fee_xof": 3000, "max_travel_distance_km": 20, "is_primary": true }
      ],
      "provider": {
        "id": "prov-1",
        "business_name": "Awa Services",
        "description": null,
        "city": "Dakar",
        "avatar_url": null,
        "verification_status": "verified",
        "average_rating": 4.7,
        "total_reviews": 23,
        "total_completed_bookings": 51,
        "is_available": true
      },
      "reviews_summary": {
        "average_rating": 4.7,
        "total_reviews": 23,
        "distribution": [
          { "stars": 5, "count": 18 },
          { "stars": 4, "count": 5 }
        ]
      }
    }
    """#

    static let bookingListJSON = #"""
    {
      "id": "bk-1",
      "booking_number": "NCH-2026-0001",
      "status": "pending",
      "scheduled_start_at": "2026-02-01T14:00:00.000Z",
      "scheduled_end_at": "2026-02-01T16:00:00.000Z",
      "total_amount_xof": 28000,
      "created_at": "2026-01-20T09:00:00.000Z",
      "payment_expires_at": null,
      "service": {
        "id": "svc-1",
        "title_fr": "Ménage professionnel",
        "base_price_xof": 25000,
        "pricing_model": "fixed"
      },
      "customer": { "first_name": "Awa", "last_name": "Diallo", "avatar_url": null },
      "provider": { "id": "prov-1", "business_name": "Awa Services", "avatar_url": null }
    }
    """#

    static let bookingDetailJSON = #"""
    {
      "id": "bk-1",
      "booking_number": "NCH-2026-0001",
      "status": "accepted",
      "scheduled_start_at": "2026-02-01T14:00:00.000Z",
      "scheduled_end_at": "2026-02-01T16:00:00.000Z",
      "actual_start_at": null,
      "actual_end_at": null,
      "address_snapshot": {
        "address_line_1": "12 Rue de la République",
        "address_line_2": null,
        "city": "Dakar",
        "region": null,
        "recipient_name": "Awa",
        "phone": "+221701234567",
        "latitude": null,
        "longitude": null
      },
      "customer_notes": "Sonner à l'interphone",
      "provider_notes": null,
      "cancellation_reason": null,
      "rejection_reason": null,
      "pricing": {
        "base_price_xof": 25000,
        "packages_price_xof": 0,
        "add_ons_price_xof": 0,
        "travel_fee_xof": 3000,
        "total_amount_xof": 28000
      },
      "payment_expires_at": "2026-01-21T09:00:00.000Z",
      "created_at": "2026-01-20T09:00:00.000Z",
      "confirmed_at": null,
      "completed_at": null,
      "service": {
        "id": "svc-1",
        "title_fr": "Ménage professionnel",
        "description_fr": "Nettoyage complet",
        "base_price_xof": 25000,
        "pricing_model": "fixed",
        "estimated_duration_minutes": 120
      },
      "provider": {
        "id": "prov-1",
        "business_name": "Awa Services",
        "description": null,
        "city": "Dakar",
        "avatar_url": null,
        "verification_status": "verified",
        "average_rating": 4.7,
        "total_reviews": 23
      },
      "selected_options": [
        { "id": "so-1", "option_type": "package", "name_fr_snapshot": "Standard", "price_xof_snapshot": 0 }
      ],
      "payment": {
        "id": "pay-1",
        "status": "pending",
        "amount_xof": 28000,
        "payment_url": "https://pay.example/checkout/1",
        "expires_at": "2026-01-21T09:00:00.000Z",
        "paid_at": null,
        "commission_amount_xof": 1400,
        "provider_amount_xof": 26600,
        "refunded_amount_xof": 0
      },
      "status_history": [
        { "id": "h-1", "from_status": null, "to_status": "pending", "changed_by_role": "customer", "reason": null, "created_at": "2026-01-20T09:00:00.000Z" },
        { "id": "h-2", "from_status": "pending", "to_status": "accepted", "changed_by_role": "provider", "reason": null, "created_at": "2026-01-20T10:00:00.000Z" }
      ],
      "viewer_role": "customer"
    }
    """#

    static let reviewJSON = #"""
    {
      "id": "rev-1",
      "rating": 5,
      "title_fr": "Excellent",
      "comment_fr": "Parfait, je recommande.",
      "provider_response": null,
      "responded_at": null,
      "created_at": "2026-01-25T18:00:00.000Z",
      "service": { "id": "svc-1", "title_fr": "Ménage professionnel" },
      "customer": { "displayName": "Awa D.", "avatarUrl": null }
    }
    """#

    static let providerDashboardJSON = #"""
    {
      "profile": {
        "id": "prov-1",
        "business_name": "Awa Services",
        "verification_status": "verified",
        "rejection_reason": null,
        "average_rating": 4.7,
        "total_reviews": 23,
        "is_available": true
      },
      "payment_account": {
        "id": "pa-1",
        "provider_id": "prov-1",
        "payment_provider": "orange_money",
        "external_account_id": null,
        "account_status": "ready",
        "payout_method": "orange_money",
        "payout_destination_masked": "+221 **•*** 67"
      },
      "counters": { "pending_requests": 2, "active_bookings": 3, "completed_bookings": 51 },
      "pending_requests": [
        {
          "id": "bk-2",
          "booking_number": "NCH-2026-0002",
          "scheduled_start_at": "2026-02-02T10:00:00.000Z",
          "scheduled_end_at": "2026-02-02T12:00:00.000Z",
          "status": "pending",
          "total_amount_xof": 25000,
          "created_at": "2026-01-26T08:00:00.000Z"
        }
      ],
      "today_bookings": [],
      "upcoming_bookings": [],
      "balance": { "total_earnings_xof": 1200000, "paid_out_xof": 900000, "pending_payout_xof": 100000, "available_xof": 200000 },
      "recent_reviews": []
    }
    """#

    static let earningsJSON = #"""
    {
      "balance": { "total_earnings_xof": 1200000, "paid_out_xof": 900000, "pending_payout_xof": 100000, "available_xof": 200000 },
      "totals": { "gross_xof": 1200000, "commission_xof": 60000, "net_xof": 1140000, "refunded_xof": 0 },
      "payment_count": 48
    }
    """#

    static let conversationJSON = #"""
    {
      "id": "conv-1",
      "booking_id": "bk-1",
      "other_participant_id": "user-9",
      "last_message_at": "2026-01-26T12:00:00.000Z",
      "last_message": {
        "content": "Merci !",
        "message_type": "text",
        "created_at": "2026-01-26T12:00:00.000Z",
        "sender_id": "user-9"
      },
      "unread_count": 2,
      "created_at": "2026-01-20T09:30:00.000Z"
    }
    """#

    static let messageJSON = #"""
    {
      "id": "msg-1",
      "sender_id": "user-1",
      "content": "Bonjour, suis-je disponible demain ?",
      "message_type": "text",
      "attachment_url": null,
      "is_read": false,
      "read_at": null,
      "created_at": "2026-01-26T12:00:00.000Z"
    }
    """#

    static let notificationJSON = #"""
    {
      "id": "notif-1",
      "type": "booking_accepted",
      "title_fr": "Réservation acceptée",
      "body_fr": "Votre demande a été acceptée.",
      "data": { "booking_id": "bk-1" },
      "is_read": false,
      "read_at": null,
      "created_at": "2026-01-26T12:00:00.000Z"
    }
    """#

    static let providerProfileJSON = #"""
    {
      "id": "prov-1",
      "user_id": "user-2",
      "business_name": "Awa Services",
      "description": "Services de qualité",
      "phone": "+221770000000",
      "city": "Dakar",
      "address": "Sacré-Cœur 3",
      "avatar_url": null,
      "years_experience": 5,
      "coverage_areas": ["Dakar", "Thiès"],
      "is_available": true,
      "slot_duration_minutes": 120,
      "max_concurrent_bookings": 3,
      "verification_status": "verified",
      "verification_submitted_at": "2026-01-01T00:00:00.000Z",
      "verification_reviewed_at": "2026-01-05T00:00:00.000Z",
      "rejection_reason": null,
      "average_rating": 4.7,
      "total_reviews": 23,
      "total_completed_bookings": 51,
      "created_at": "2025-12-01T00:00:00.000Z",
      "payment_account": {
        "id": "pa-1",
        "provider_id": "prov-1",
        "payment_provider": "orange_money",
        "external_account_id": null,
        "account_status": "ready",
        "payout_method": "orange_money",
        "payout_destination_masked": "+221 **•*** 67"
      }
    }
    """#

    static let publicProviderJSON = #"""
    {
      "id": "prov-1",
      "business_name": "Awa Services",
      "description": "Services de qualité",
      "city": "Dakar",
      "avatar_url": null,
      "verification_status": "verified",
      "average_rating": 4.7,
      "total_reviews": 23,
      "total_completed_bookings": 51,
      "is_available": true,
      "member_since": "2025-12-01T00:00:00.000Z",
      "approved_services_count": 4
    }
    """#

    // MARK: - Admin

    static let adminUserJSON = #"""
    {
      "id": "user-admin",
      "email": "admin@natch.sn",
      "role": "admin",
      "email_verified": true,
      "phone_verified": true,
      "first_name": "Admin",
      "last_name": "Natch",
      "avatar_url": null,
      "phone": "+221338000000",
      "is_provider": false
    }
    """#

    static let adminOverviewJSON = #"""
    {
      "users": { "customers": 12, "providers": 4, "verified_providers": 3, "pending_verifications": 1 },
      "catalog": { "services": 8, "pending_review": 2 },
      "bookings": { "total": 20, "completed": 15, "cancelled": 2, "disputed": 1 },
      "financial": {
        "transaction_volume_xof": 450000,
        "commission_revenue_xof": 45000,
        "provider_proceeds_xof": 405000,
        "pending_payouts_xof": 50000,
        "pending_payouts_count": 1
      },
      "disputes": { "open": 1 }
    }
    """#

    static let adminUserRowJSON = #"""
    {
      "id": "user-9",
      "email": "client@natch.sn",
      "role": "customer",
      "is_active": true,
      "suspended_at": null,
      "suspended_reason": null,
      "deleted_at": null,
      "created_at": "2026-01-10T10:00:00.000Z",
      "last_login_at": "2026-01-15T12:00:00.000Z",
      "first_name": "Awa",
      "last_name": "Diop",
      "avatar_url": null
    }
    """#

    static let adminServiceJSON = #"""
    {
      "id": "svc-9",
      "title_fr": "Ménage complet à domicile",
      "description_fr": "Grand nettoyage complet de votre maison, produits inclus.",
      "base_price_xof": 15000,
      "moderation_status": "pending_review",
      "moderation_note": null,
      "submitted_at": "2026-01-14T09:00:00.000Z",
      "created_at": "2026-01-13T09:00:00.000Z",
      "provider": {
        "id": "prov-9",
        "business_name": "Natch Services Dakar",
        "verification_status": "verified"
      },
      "category": { "id": "cat-1", "name_fr": "Ménage à domicile" }
    }
    """#

    static let adminProviderJSON = #"""
    {
      "id": "prov-9",
      "business_name": "Natch Services Dakar",
      "city": "Dakar",
      "verification_status": "pending_verification",
      "rejection_reason": null,
      "average_rating": 4.8,
      "total_reviews": 12,
      "total_completed_bookings": 30,
      "is_available": true,
      "submitted_at": "2026-01-14T09:00:00.000Z",
      "created_at": "2026-01-01T09:00:00.000Z",
      "email": "prestataire@natch.sn",
      "first_name": "Moussa",
      "last_name": "Ndiaye"
    }
    """#

    static let adminBookingJSON = #"""
    {
      "id": "bk-9",
      "booking_number": "NCH-2026-0009",
      "status": "pending",
      "scheduled_start_at": "2026-02-01T14:00:00.000Z",
      "total_amount_xof": 28000,
      "created_at": "2026-01-20T09:00:00.000Z",
      "customer_email": "client@natch.sn",
      "customer_name": "Awa Diop",
      "provider_business_name": "Natch Services Dakar"
    }
    """#

    /// Builds an unsigned JWT-shaped token with a real `exp` claim so the
    /// client's proactive-expiry check can be exercised in tests.
    static func makeJWT(expiry: Date = Date().addingTimeInterval(3600), subject: String = "user-1") -> String {
        func segment(_ dict: [String: Any]) -> String {
            let data = try! JSONSerialization.data(withJSONObject: dict)
            return data.base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
        }
        let header = segment(["alg": "HS256", "typ": "JWT"])
        let payload = segment(["exp": Int(expiry.timeIntervalSince1970), "sub": subject])
        return "\(header).\(payload).signature"
    }

    /// Wraps a payload in the `{ data: … }` envelope the backend uses.
    static func dataEnvelope(_ json: String) -> Data {
        Data(("{ \"data\": " + json + " }").utf8)
    }

    static func pageEnvelope(_ json: String, hasMore: Bool = false, cursor: String? = nil) -> Data {
        let cursorJSON = cursor.map { "\"\($0)\"" } ?? "null"
        let payload = #"""
        { "data": \#(json), "meta": { "pagination": { "cursor": \#(cursorJSON), "hasMore": \#(hasMore), "limit": 20 } } }
        """#
        return Data(payload.utf8)
    }

    static func errorEnvelope(code: String, message: String, statusCode: Int = 400) -> Data {
        Data(#"{ "error": { "code": "\#(code)", "message": "\#(message)", "details": null } }"#.utf8)
    }
}