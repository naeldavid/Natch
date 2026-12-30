import XCTest
@testable import Natch

/// Decodes realistic backend JSON into every model. These fixtures mirror the
/// exact response shapes verified in `backend/src/modules/*`.
final class ModelDecodingTests: XCTestCase {
    private let decoder = JSONCoding.decoder

    // MARK: - User & auth

    func testDecodesUser() throws {
        let user = try decoder.decode(User.self, from: Data(Fixtures.userJSON.utf8))
        XCTAssertEqual(user.id, "user-1")
        XCTAssertEqual(user.firstName, "Awa")
        XCTAssertEqual(user.lastName, "Diallo")
        XCTAssertEqual(user.displayName, "Awa Diallo")
        XCTAssertEqual(user.initials, "AD")
        XCTAssertTrue(user.emailVerified)
        XCTAssertFalse(user.isProvider)
        XCTAssertNil(user.avatarURL)
        XCTAssertEqual(user.role, .customer)
    }

    func testDecodesProviderUser() throws {
        let user = try decoder.decode(User.self, from: Data(Fixtures.providerUserJSON.utf8))
        XCTAssertTrue(user.isProvider)
        XCTAssertNotNil(user.avatarURL)
        XCTAssertEqual(user.role, .provider)
    }

    func testDecodesAuthResult() throws {
        let json = #"""
        {
          "session": { "access_token": "abc", "refresh_token": "def", "expires_in": 3600 },
          "user": \#(Fixtures.userJSON)
        }
        """#
        let result = try decoder.decode(AuthResult.self, from: Data(json.utf8))
        XCTAssertEqual(result.session.accessToken, "abc")
        XCTAssertEqual(result.session.refreshToken, "def")
        XCTAssertEqual(result.user.id, "user-1")
    }

    func testDecodesAddressRow() throws {
        let json = #"""
        {
          "id": "addr-1",
          "label": "Domicile",
          "recipient_name": "Awa",
          "phone": "+221700000000",
          "address_line_1": "12 Rue Verte",
          "address_line_2": null,
          "city": "Dakar",
          "region": "Dakar",
          "postal_code": null,
          "country": "SN",
          "latitude": 14.7,
          "longitude": -17.4,
          "is_default": true
        }
        """#
        let address = try decoder.decode(Address.self, from: Data(json.utf8))
        XCTAssertEqual(address.displayTitle, "Domicile")
        XCTAssertEqual(address.fullAddress, "12 Rue Verte, Dakar, Dakar")
        XCTAssertTrue(address.isDefault)
    }

    // MARK: - Catalog

    func testDecodesCategory() throws {
        let category = try decoder.decode(Category.self, from: Data(Fixtures.categoryJSON.utf8))
        XCTAssertEqual(category.nameFr, "Ménage")
        XCTAssertEqual(category.slug, "menage")
        XCTAssertEqual(category.serviceCount, 12)
        XCTAssertNil(category.children)
    }

    func testDecodesServiceListItem() throws {
        let service = try decoder.decode(ServiceListItem.self, from: Data(Fixtures.serviceListItemJSON.utf8))
        XCTAssertEqual(service.titleFr, "Ménage professionnel")
        XCTAssertEqual(service.basePriceXof, 25000)
        XCTAssertEqual(service.pricingModel, .fixed)
        XCTAssertTrue(service.isFeatured)
        XCTAssertEqual(service.category?.nameFr, "Ménage")
        XCTAssertEqual(service.provider?.businessName, "Awa Services")
        XCTAssertTrue(service.provider?.isVerified == true)
        XCTAssertNotNil(service.imageUrl)
        // Public search responses omit moderation status / active flag.
        XCTAssertNil(service.moderationStatus)
        XCTAssertNil(service.isActive)
    }

    func testDecodesServiceDetail() throws {
        let service = try decoder.decode(ServiceDetail.self, from: Data(Fixtures.serviceDetailJSON.utf8))
        XCTAssertEqual(service.pricingModel, .startingFrom)
        XCTAssertEqual(service.images.count, 2)
        XCTAssertTrue(service.images[0].isPrimary)
        XCTAssertEqual(service.packages.first?.priceXof, 25000)
        XCTAssertEqual(service.addOns.first?.priceXof, 5000)
        XCTAssertEqual(service.locations.first?.locationType, .providerTravels)
        XCTAssertEqual(service.locations.first?.travelFeeXof, 3000)
        XCTAssertTrue(service.locations.first!.isPrimary)
        XCTAssertEqual(service.reviewsSummary.totalReviews, 23)
        XCTAssertEqual(service.reviewsSummary.distribution.count, 2)
        // Primary image resolution prefers isPrimary.
        XCTAssertEqual(service.primaryImageURL?.absoluteString, "https://cdn.natch.sn/img/1.jpg")
    }

    func testDecodesPricingModelSnakeCase() throws {
        let json = #"{"pricing_model": "starting_from"}"#
        // Round-trip through an enum-decoding struct to prove raw mapping.
        struct Wrapper: Decodable { let pricingModel: PricingModel }
        let wrapper = try decoder.decode(Wrapper.self, from: Data(json.utf8))
        XCTAssertEqual(wrapper.pricingModel, .startingFrom)
    }

    // MARK: - Bookings

    func testDecodesBookingListItem() throws {
        let booking = try decoder.decode(BookingListItem.self, from: Data(Fixtures.bookingListJSON.utf8))
        XCTAssertEqual(booking.bookingNumber, "NCH-2026-0001")
        XCTAssertEqual(booking.status, .pending)
        XCTAssertEqual(booking.totalAmountXof, 28000)
        XCTAssertEqual(booking.service?.titleFr, "Ménage professionnel")
        XCTAssertEqual(booking.customer?.displayName, "Awa Diallo")
        XCTAssertEqual(booking.provider?.businessName, "Awa Services")
        XCTAssertTrue(booking.status.isAwaitingProvider)
    }

    func testDecodesBookingDetail() throws {
        let booking = try decoder.decode(Booking.self, from: Data(Fixtures.bookingDetailJSON.utf8))
        XCTAssertEqual(booking.status, .accepted)
        XCTAssertTrue(booking.status.isAwaitingPayment)
        XCTAssertTrue(booking.isCustomer)
        XCTAssertFalse(booking.isProviderViewer)

        // Pricing
        XCTAssertEqual(booking.pricing.travelFeeXof, 3000)
        XCTAssertEqual(booking.pricing.totalAmountXof, 28000)

        // Address snapshot
        XCTAssertEqual(booking.addressSnapshot?.addressLine1, "12 Rue de la République")
        XCTAssertEqual(booking.addressSnapshot?.displayLine, "12 Rue de la République, Dakar")

        // Payment
        XCTAssertEqual(booking.payment?.status, .pending)
        XCTAssertEqual(booking.payment?.amountXof, 28000)
        XCTAssertEqual(booking.payment?.commissionAmountXof, 1400)
        XCTAssertEqual(booking.payment?.providerAmountXof, 26600)

        // Options + history
        XCTAssertEqual(booking.selectedOptions.count, 1)
        XCTAssertEqual(booking.selectedOptions.first?.nameFrSnapshot, "Standard")
        XCTAssertEqual(booking.statusHistory.count, 2)
        XCTAssertEqual(booking.statusHistory.last?.toStatus, "accepted")
    }

    func testBookingStatusLifecycleLogic() {
        XCTAssertTrue(BookingStatus.pending.isAwaitingProvider)
        XCTAssertTrue(BookingStatus.accepted.isAwaitingPayment)
        XCTAssertTrue(BookingStatus.confirmed.isConfirmed)
        XCTAssertTrue(BookingStatus.inProgress.isInProgress)
        XCTAssertTrue(BookingStatus.completed.isCompleted)

        XCTAssertTrue(BookingStatus.completed.isFinal)
        XCTAssertTrue(BookingStatus.cancelled.isFinal)
        XCTAssertFalse(BookingStatus.pending.isFinal)
        XCTAssertFalse(BookingStatus.disputed.isFinal)

        XCTAssertTrue(BookingStatus.pending.canCancel)
        XCTAssertTrue(BookingStatus.accepted.canCancel)
        XCTAssertTrue(BookingStatus.confirmed.canCancel)
        XCTAssertFalse(BookingStatus.completed.canCancel)
        XCTAssertFalse(BookingStatus.cancelled.canCancel)

        XCTAssertTrue(BookingStatus.completed.canReview)
        XCTAssertFalse(BookingStatus.pending.canReview)

        // All raw values decode.
        for raw in ["pending", "accepted", "rejected", "confirmed", "in_progress", "completed", "cancelled", "refunded", "disputed"] {
            XCTAssertNotNil(BookingStatus(rawValue: raw), "Missing status: \(raw)")
        }
    }

    // MARK: - Payments

    func testPaymentStatusLogic() {
        XCTAssertTrue(PaymentStatus.succeeded.isTerminal)
        XCTAssertTrue(PaymentStatus.failed.isTerminal)
        XCTAssertFalse(PaymentStatus.pending.isTerminal)
        XCTAssertFalse(PaymentStatus.created.isTerminal)
    }

    func testDecodesPublicConfigSnakeAndCamel() throws {
        // snake_case (dynamic dictionary keys are NOT rewritten by
        // convertFromSnakeCase, which is why PublicConfig checks both forms)
        let snake = #"""
        { "payments_enabled": true, "payment_provider": "paystack", "platform_currency": "XOF",
          "platform_timezone": "Africa/Dakar", "cancellation_window_hours": 24, "max_booking_advance_days": 60 }
        """#
        let config = try decoder.decode(PublicConfig.self, from: Data(snake.utf8))
        XCTAssertEqual(config.paymentsEnabled, true)
        XCTAssertEqual(config.paymentProvider, "paystack")
        XCTAssertEqual(config.cancellationWindowHours, 24)

        // camelCase form
        let camel = #"""
        { "paymentsEnabled": false, "paymentProvider": null }
        """#
        let config2 = try decoder.decode(PublicConfig.self, from: Data(camel.utf8))
        XCTAssertEqual(config2.paymentsEnabled, false)
        XCTAssertNil(config2.paymentProvider)

        // Empty dictionary
        let config3 = try decoder.decode(PublicConfig.self, from: Data("{}".utf8))
        XCTAssertNil(config3.paymentsEnabled)
    }

    // MARK: - Provider

    func testDecodesProviderProfile() throws {
        let profile = try decoder.decode(ProviderProfile.self, from: Data(Fixtures.providerProfileJSON.utf8))
        XCTAssertEqual(profile.businessName, "Awa Services")
        XCTAssertEqual(profile.verificationStatus, .verified)
        XCTAssertTrue(profile.verificationStatus.isVerified)
        XCTAssertEqual(profile.coverageAreas, ["Dakar", "Thiès"])
        XCTAssertEqual(profile.paymentAccount?.accountStatus, .ready)
        XCTAssertTrue(profile.paymentAccount?.isReady == true)
        XCTAssertEqual(profile.paymentAccount?.payoutDestinationMasked, "+221 **•*** 67")
    }

    func testDecodesPublicProviderProfile() throws {
        let profile = try decoder.decode(ProviderPublicProfile.self, from: Data(Fixtures.publicProviderJSON.utf8))
        XCTAssertEqual(profile.approvedServicesCount, 4)
        XCTAssertEqual(profile.verificationStatus, .verified)
        XCTAssertFalse(profile.avatarURL.map { !$0.absoluteString.isEmpty } ?? false)
    }

    func testDecodesProviderDashboard() throws {
        let dashboard = try decoder.decode(ProviderDashboard.self, from: Data(Fixtures.providerDashboardJSON.utf8))
        XCTAssertEqual(dashboard.profile.businessName, "Awa Services")
        XCTAssertEqual(dashboard.counters.pendingRequests, 2)
        XCTAssertEqual(dashboard.counters.activeBookings, 3)
        XCTAssertEqual(dashboard.pendingRequests.count, 1)
        XCTAssertEqual(dashboard.pendingRequests.first?.status, .pending)
        XCTAssertEqual(dashboard.balance.availableXof, 200000)
        XCTAssertEqual(dashboard.balance.pendingPayoutXof, 100000)
        XCTAssertEqual(dashboard.paymentAccount?.accountStatus, .ready)
    }

    func testDecodesEarnings() throws {
        let earnings = try decoder.decode(ProviderEarnings.self, from: Data(Fixtures.earningsJSON.utf8))
        XCTAssertEqual(earnings.totals.grossXof, 1200000)
        XCTAssertEqual(earnings.totals.commissionXof, 60000)
        XCTAssertEqual(earnings.totals.netXof, 1140000)
        XCTAssertEqual(earnings.paymentCount, 48)
        XCTAssertEqual(earnings.balance.availableXof, 200000)
    }

    func testDecodesWeeklyAvailability() throws {
        let json = #"""
        { "id": "wa-1", "day_of_week": 3, "start_time": "08:00", "end_time": "18:00", "is_active": true }
        """#
        let slot = try decoder.decode(WeeklyAvailability.self, from: Data(json.utf8))
        XCTAssertEqual(slot.dayOfWeek, 3)
        XCTAssertEqual(slot.dayName, "Jeudi")
        XCTAssertEqual(slot.timeRange, "08:00 – 18:00")
    }

    func testVerificationStatusMapping() {
        XCTAssertEqual(VerificationStatus(rawValue: "pending_verification"), .pendingVerification)
        XCTAssertEqual(VerificationStatus.unverified.displayName, "Non vérifié")
        XCTAssertFalse(VerificationStatus.pendingVerification.isVerified)
    }

    // MARK: - Reviews

    func testDecodesReviewListItem() throws {
        let review = try decoder.decode(ReviewListItem.self, from: Data(Fixtures.reviewJSON.utf8))
        XCTAssertEqual(review.rating, 5)
        XCTAssertEqual(review.authorName, "Awa D.")
        XCTAssertEqual(review.service?.titleFr, "Ménage professionnel")
        XCTAssertFalse(review.hasProviderResponse)
    }

    func testDecodesReviewWithoutEmbeds() throws {
        // Raw-row shape: no service/customer embeds — must still decode.
        let json = #"""
        {
          "id": "rev-2",
          "rating": 4,
          "title_fr": null,
          "comment_fr": null,
          "provider_response": "Merci !",
          "responded_at": "2026-01-26T10:00:00.000Z",
          "created_at": "2026-01-25T18:00:00.000Z"
        }
        """#
        let review = try decoder.decode(ReviewListItem.self, from: Data(json.utf8))
        XCTAssertNil(review.service)
        XCTAssertNil(review.customer)
        XCTAssertEqual(review.authorName, "Client")
        XCTAssertTrue(review.hasProviderResponse)
    }

    // MARK: - Messaging

    func testDecodesConversation() throws {
        let conversation = try decoder.decode(Conversation.self, from: Data(Fixtures.conversationJSON.utf8))
        XCTAssertEqual(conversation.unreadCount, 2)
        XCTAssertEqual(conversation.lastMessage?.content, "Merci !")
        XCTAssertEqual(conversation.lastMessage?.messageType, .text)
    }

    func testDecodesMessage() throws {
        let message = try decoder.decode(Message.self, from: Data(Fixtures.messageJSON.utf8))
        XCTAssertEqual(message.messageType, .text)
        XCTAssertFalse(message.isRead)
        XCTAssertNil(message.attachmentURL)
    }

    // MARK: - Notifications

    func testDecodesNotification() throws {
        let notification = try decoder.decode(AppNotification.self, from: Data(Fixtures.notificationJSON.utf8))
        XCTAssertEqual(notification.type, "booking_accepted")
        XCTAssertEqual(notification.bookingId, "bk-1")
        XCTAssertFalse(notification.isRead)
        XCTAssertEqual(notification.typeMetadata.label, "Réservation acceptée")
    }

    func testUnknownNotificationTypeFallsBack() throws {
        let json = #"""
        {
          "id": "notif-2",
          "type": "some_future_type",
          "title_fr": "Quoi de neuf",
          "body_fr": null,
          "data": null,
          "is_read": true,
          "read_at": "2026-01-26T12:00:00.000Z",
          "created_at": "2026-01-26T12:00:00.000Z"
        }
        """#
        let notification = try decoder.decode(AppNotification.self, from: Data(json.utf8))
        XCTAssertEqual(notification.typeMetadata.label, "Notification")
        XCTAssertEqual(notification.typeMetadata.symbol, "bell")
    }

    // MARK: - Encoding

    func testCreateBookingInputEncodesCamelCase() throws {
        let input = CreateBookingInput(
            serviceId: "svc-1",
            scheduledStart: "2026-02-01T14:00:00Z",
            packageIds: ["pkg-1"],
            addOnIds: nil,
            address: AddressSnapshot(
                addressLine1: "12 Rue Verte",
                addressLine2: nil,
                city: "Dakar",
                region: nil,
                recipientName: "Awa",
                phone: nil,
                latitude: nil,
                longitude: nil
            ),
            customerNotes: nil
        )
        let data = try JSONCoding.encoder.encode(input)
        let object = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        XCTAssertEqual(object["serviceId"] as? String, "svc-1")
        XCTAssertEqual(object["scheduledStart"] as? String, "2026-02-01T14:00:00Z")
        XCTAssertEqual(object["packageIds"] as? [String], ["pkg-1"])
        XCTAssertNil(object["addOnIds"])
        let address = object["address"] as? [String: Any]
        XCTAssertEqual(address?["addressLine1"] as? String, "12 Rue Verte")
    }

    func testAddressSnapshotRoundTrips() throws {
        let snapshot = AddressSnapshot(
            addressLine1: "Rue Verte",
            addressLine2: nil,
            city: "Dakar",
            region: nil,
            recipientName: nil,
            phone: nil,
            latitude: nil,
            longitude: nil
        )
        let data = try JSONCoding.encoder.encode(snapshot)
        let decoded = try JSONCoding.decoder.decode(AddressSnapshot.self, from: data)
        XCTAssertEqual(decoded.addressLine1, "Rue Verte")
        XCTAssertEqual(decoded.city, "Dakar")
    }

    func testServiceInputEncodesSnakeCaseLocationType() throws {
        let input = ServiceInput(
            categoryId: "cat-1",
            titleFr: "Test",
            descriptionFr: "Desc",
            pricingModel: .hourly,
            basePriceXof: 5000,
            estimatedDurationMinutes: 60,
            images: nil,
            packages: nil,
            addOns: nil,
            locations: [ServiceLocationInput(locationType: .providerTravels, city: "Dakar", addressLine1: nil, travelFeeXof: 2000, isPrimary: true)]
        )
        let data = try JSONCoding.encoder.encode(input)
        let object = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        let locations = object["locations"] as? [[String: Any]]
        XCTAssertEqual(locations?.first?["locationType"] as? String, "provider_travels")
        XCTAssertEqual(object["pricingModel"] as? String, "hourly")
    }

    // MARK: - Date leniency

    func testFlexibleDateParsesAllBackendFormats() {
        XCTAssertNotNil(FlexibleDate.date(from: "2026-01-15T10:30:00.000Z"))
        XCTAssertNotNil(FlexibleDate.date(from: "2026-01-15T10:30:00Z"))
        XCTAssertNotNil(FlexibleDate.date(from: "2026-01-15"))
        XCTAssertNil(FlexibleDate.date(from: "not a date"))
    }

    func testDateColumnDecodesViaSharedDecoder() throws {
        // `date` columns come back as `yyyy-MM-dd` (UnavailableDate rows).
        let json = #"""
        { "id": "ud-1", "start_date": "2026-03-01", "end_date": "2026-03-05", "reason": "Congés" }
        """#
        let date = try decoder.decode(UnavailableDate.self, from: Data(json.utf8))
        XCTAssertEqual(date.startDate, "2026-03-01")
        XCTAssertEqual(date.endDate, "2026-03-05")
        XCTAssertEqual(date.reason, "Congés")
    }

    // MARK: - Admin

    func testDecodesAdminUserRole() throws {
        let user = try decoder.decode(User.self, from: Data(Fixtures.adminUserJSON.utf8))
        XCTAssertEqual(user.role, .admin)
        XCTAssertEqual(user.displayName, "Admin Natch")
        XCTAssertFalse(user.isProvider)
    }

    func testDecodesAdminOverview() throws {
        let overview = try decoder.decode(AdminOverview.self, from: Data(Fixtures.adminOverviewJSON.utf8))
        XCTAssertEqual(overview.users.customers, 12)
        XCTAssertEqual(overview.users.verifiedProviders, 3)
        XCTAssertEqual(overview.users.pendingVerifications, 1)
        XCTAssertEqual(overview.catalog.pendingReview, 2)
        XCTAssertEqual(overview.bookings.completed, 15)
        XCTAssertEqual(overview.financial.transactionVolumeXof, 450000)
        XCTAssertEqual(overview.financial.pendingPayoutsCount, 1)
        XCTAssertEqual(overview.disputes.open, 1)
    }

    func testDecodesAdminUserRow() throws {
        let row = try decoder.decode(AdminUserRow.self, from: Data(Fixtures.adminUserRowJSON.utf8))
        XCTAssertEqual(row.email, "client@natch.sn")
        XCTAssertEqual(row.displayName, "Awa Diop")
        XCTAssertEqual(row.initials, "AD")
        XCTAssertEqual(row.roleDisplayName, "Client")
        XCTAssertTrue(row.isActive)
        XCTAssertNil(row.suspendedAt)
    }

    func testDecodesAdminModerationService() throws {
        let service = try decoder.decode(AdminModerationService.self, from: Data(Fixtures.adminServiceJSON.utf8))
        XCTAssertEqual(service.titleFr, "Ménage complet à domicile")
        XCTAssertEqual(service.moderationStatus, .pendingReview)
        XCTAssertEqual(service.provider?.businessName, "Natch Services Dakar")
        XCTAssertEqual(service.category?.nameFr, "Ménage à domicile")
        XCTAssertEqual(service.basePriceXof, 15000)
        XCTAssertNotNil(service.submittedAt)
    }

    func testFlexibleDateParsesPostgrestMicrosecondsWithOffset() throws {
        // PostgREST emits timestamptz with 6 fractional digits and a numeric
        // UTC offset (e.g. `+03:00` for Dakar); make sure live payloads decode.
        let date = try XCTUnwrap(FlexibleDate.date(from: "2026-12-30T15:49:16.972312+03:00"))
        let utc = ISO8601DateFormatter()
        utc.formatOptions = [.withInternetDateTime]
        let reference = try XCTUnwrap(utc.date(from: "2026-12-30T12:49:16Z"))
        // ISO8601DateFormatter keeps millisecond precision.
        XCTAssertEqual(date.timeIntervalSince1970, reference.timeIntervalSince1970 + 0.972, accuracy: 0.001)
    }

    func testDecodesAdminProviderAndBookingRows() throws {
        let provider = try decoder.decode(AdminProviderRow.self, from: Data(Fixtures.adminProviderJSON.utf8))
        XCTAssertEqual(provider.businessName, "Natch Services Dakar")
        XCTAssertEqual(provider.verificationStatus, .pendingVerification)
        XCTAssertEqual(provider.contactName, "Moussa Ndiaye")
        XCTAssertEqual(provider.totalCompletedBookings, 30)

        let booking = try decoder.decode(AdminBookingRow.self, from: Data(Fixtures.adminBookingJSON.utf8))
        XCTAssertEqual(booking.bookingNumber, "NCH-2026-0009")
        XCTAssertEqual(booking.status, .pending)
        XCTAssertEqual(booking.customerDisplay, "Awa Diop")
        XCTAssertEqual(booking.providerBusinessName, "Natch Services Dakar")
        XCTAssertEqual(booking.totalAmountXof, 28000)
    }
}