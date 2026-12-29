import SwiftUI

@MainActor
final class BookingDetailViewModel: ObservableObject {
    @Published var booking: Booking?
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var isActing = false
    @Published var actingError: APIError?

    // Payment
    @Published var isPaying = false
    @Published var paymentState: PaymentState = .idle

    enum PaymentState: Equatable {
        case idle
        case openingCheckout
        case polling
        case succeeded
        case failed(String)
        case unavailable(String) // payments disabled / commission unset
    }

    // Review
    @Published var reviewRating = 5
    @Published var reviewTitle = ""
    @Published var reviewComment = ""
    @Published var isSubmittingReview = false
    @Published var reviewSubmitted = false
    @Published var reviewError: APIError?

    private let container: ServiceContainer
    let bookingId: String

    init(bookingId: String, container: ServiceContainer = .shared) {
        self.bookingId = bookingId
        self.container = container
    }

    func load() async {
        isLoading = booking == nil
        error = nil
        defer { isLoading = false }
        do {
            booking = try await container.bookings.detail(bookingId)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    // MARK: - Lifecycle actions

    private func perform(_ action: @escaping () async throws -> Booking) async {
        isActing = true
        actingError = nil
        defer { isActing = false }
        do {
            booking = try await action()
        } catch {
            actingError = error as? APIError ?? .network(error)
        }
    }

    func accept() async { await perform { try await self.container.bookings.accept(self.bookingId) } }
    func reject(reason: String?) async {
        await perform { try await self.container.bookings.reject(self.bookingId, reason: reason) }
    }
    func cancel(reason: String?) async {
        await perform { try await self.container.bookings.cancel(self.bookingId, reason: reason) }
    }
    func start() async { await perform { try await self.container.bookings.start(self.bookingId) } }
    func complete() async { await perform { try await self.container.bookings.complete(self.bookingId) } }

    func openDispute(reason: String, description: String?) async {
        isActing = true
        actingError = nil
        defer { isActing = false }
        do {
            _ = try await container.bookings.openDispute(bookingId, OpenDisputeInput(reason: reason, description: description))
            await load()
        } catch {
            actingError = error as? APIError ?? .network(error)
        }
    }

    // MARK: - Payment (honest states — never simulates success)

    func pay() async {
        guard let booking, booking.status == .accepted || booking.status == .pending else { return }
        isPaying = true
        defer { isPaying = false }
        do {
            paymentState = .openingCheckout
            let intent = try await container.payments.createIntent(
                bookingId: booking.id,
                method: nil,
                idempotencyKey: UUID().uuidString
            )
            // Open the hosted checkout page when the provider supplies one.
            if let urlString = intent.checkoutUrl, let url = URL(string: urlString) {
                await MainActor.run { paymentState = .polling }
                await openExternal(url)
            }
            await pollPayment(paymentId: intent.paymentId)
        } catch let apiError as APIError {
            if apiError.isPaymentsDisabled || apiError.isCommissionUnset {
                paymentState = .unavailable(
                    apiError.isCommissionUnset
                        ? "Le paiement n'est pas encore disponible : la configuration des commissions n'est pas terminée."
                        : "Le paiement en ligne n'est pas encore activé sur la plateforme."
                )
            } else {
                paymentState = .failed(apiError.errorDescription ?? "Paiement impossible.")
            }
        } catch {
            paymentState = .failed((error as? APIError)?.errorDescription ?? "Paiement impossible.")
        }
    }

    private func openExternal(_ url: URL) async {
        await MainActor.run {
            if let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
               let window = scene.windows.first {
                UIApplication.shared.open(url, options: [:], completionHandler: nil)
                _ = window // keep reference alive; opening is app-level.
            }
        }
    }

    /// Polls the payment status until terminal or timeout (~2 minutes).
    func pollPayment(paymentId: String) async {
        paymentState = .polling
        let deadline = Date().addingTimeInterval(120)
        while Date() < deadline {
            do {
                let detail = try await container.payments.detail(paymentId)
                switch detail.status {
                case .succeeded:
                    paymentState = .succeeded
                    await load()
                    return
                case .failed:
                    paymentState = .failed("Paiement échoué. \(detail.failureReason ?? "")")
                    return
                case .cancelled:
                    paymentState = .failed("Paiement annulé.")
                    return
                case .refunded, .partiallyRefunded, .created, .pending:
                    break
                }
            } catch {
                // Keep polling through transient errors.
            }
            try? await Task.sleep(nanoseconds: 3_000_000_000)
        }
        paymentState = .idle
        await load()
    }

    // MARK: - Review

    func submitReview() async {
        guard reviewRating >= 1, !reviewSubmitted else { return }
        isSubmittingReview = true
        reviewError = nil
        defer { isSubmittingReview = false }
        do {
            _ = try await container.reviews.create(
                CreateReviewInput(
                    bookingId: bookingId,
                    rating: reviewRating,
                    titleFr: reviewTitle.nTrimmed.isEmpty ? nil : reviewTitle.nTrimmed,
                    commentFr: reviewComment.nTrimmed.isEmpty ? nil : reviewComment.nTrimmed
                )
            )
            reviewSubmitted = true
            await load()
        } catch {
            reviewError = error as? APIError ?? .network(error)
        }
    }
}

struct BookingDetailView: View {
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: BookingDetailViewModel
    @State private var showCancelSheet = false
    @State private var showRejectSheet = false
    @State private var showDisputeSheet = false
    @State private var cancelReason = ""
    @State private var rejectReason = ""
    @State private var disputeReason = ""
    @State private var disputeDescription = ""

    init(bookingId: String, container: ServiceContainer = .shared) {
        self._viewModel = StateObject(wrappedValue: BookingDetailViewModel(bookingId: bookingId, container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.booking == nil {
                LoadingState()
            } else if let error = viewModel.error, viewModel.booking == nil {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if let booking = viewModel.booking {
                content(booking)
            }
        }
        .background(Color.background.ignoresSafeArea())
        .navigationTitle("Réservation")
        .navigationBarTitleDisplayMode(.inline)
        .task { await viewModel.load() }
    }

    @ViewBuilder
    private func content(_ booking: Booking) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Spacing.lg) {
                if let actingError = viewModel.actingError {
                    ErrorBanner(message: actingError.errorDescription ?? "Erreur")
                }

                statusCard(booking)
                serviceCard(booking)
                scheduleCard(booking)
                pricingCard(booking)
                if let address = booking.addressSnapshot, !address.displayLine.isEmpty {
                    addressCard(address)
                }
                if let notes = booking.customerNotes, !notes.isEmpty {
                    notesCard(title: "Vos notes", notes: notes)
                }
                if let notes = booking.providerNotes, !notes.isEmpty {
                    notesCard(title: "Notes du prestataire", notes: notes)
                }
                paymentCard(booking)
                if booking.isCustomer, booking.status.canReview, !viewModel.reviewSubmitted {
                    reviewCard(booking)
                }
                actionsCard(booking)
                historyCard(booking)
            }
            .padding(Spacing.screenPadding)
            .padding(.bottom, Spacing.xxl)
        }
        .sheet(isPresented: $showCancelSheet) {
            reasonSheet(
                title: "Annuler la réservation",
                placeholder: "Pourquoi annulez-vous ? (facultatif)",
                text: $cancelReason
            ) {
                Task {
                    await viewModel.cancel(reason: cancelReason.nTrimmed.isEmpty ? nil : cancelReason.nTrimmed)
                    showCancelSheet = false
                }
            }
        }
        .sheet(isPresented: $showRejectSheet) {
            reasonSheet(
                title: "Refuser la demande",
                placeholder: "Expliquez le refus au client (facultatif)",
                text: $rejectReason
            ) {
                Task {
                    await viewModel.reject(reason: rejectReason.nTrimmed.isEmpty ? nil : rejectReason.nTrimmed)
                    showRejectSheet = false
                }
            }
        }
        .sheet(isPresented: $showDisputeSheet) {
            disputeSheet
        }
    }

    // MARK: - Cards

    private func statusCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                Text(booking.bookingNumber)
                    .nCaption1
                    .foregroundColor(.textTertiary)
                    .font(.system(.caption, design: .monospaced))
                Spacer()
                AnyStatusBadge(booking.status)
            }
            Text(statusMessage(booking))
                .nBody
                .foregroundColor(.textSecondary)
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func statusMessage(_ booking: Booking) -> String {
        if booking.isCustomer {
            switch booking.status {
            case .pending: return "Votre demande a été envoyée. En attente de la réponse du prestataire."
            case .accepted: return "Demande acceptée ! Procédez au paiement pour confirmer votre réservation."
            case .confirmed: return "Réservation confirmée et payée. À bientôt !"
            case .inProgress: return "Prestation en cours."
            case .completed: return "Prestation terminée. Nous espérons que vous avez été satisfait !"
            case .rejected: return "Le prestataire a refusé votre demande." + (booking.rejectionReason.map { " Motif : \($0)" } ?? "")
            case .cancelled: return "Réservation annulée."
            case .refunded: return "Réservation remboursée."
            case .disputed: return "Un litige a été ouvert. Notre équipe examine le dossier."
            }
        } else {
            switch booking.status {
            case .pending: return "Nouvelle demande à traiter : acceptez ou refusez."
            case .accepted: return "Demande acceptée. En attente du paiement du client."
            case .confirmed: return "Réervation confirmée. Préparez la prestation."
            case .inProgress: return "Prestation en cours. Terminez-la quand elle est faite."
            case .completed: return "Prestation terminée."
            case .rejected: return "Vous avez refusé cette demande."
            case .cancelled: return "Réservation annulée."
            case .refunded: return "Réservation remboursée."
            case .disputed: return "Litige ouvert sur cette réservation."
            }
        }
    }

    private func serviceCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            if let service = booking.service {
                Text(service.titleFr)
                    .nHeadline
                    .foregroundColor(.textPrimary)
                if let duration = service.estimatedDurationMinutes {
                    Label("\(duration) min", systemImage: "clock")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
            }
            if booking.isCustomer, let provider = booking.provider {
                Divider()
                Button {
                    router.push(.providerProfile(provider.id), on: .bookings)
                } label: {
                    HStack(spacing: Spacing.md) {
                        NatchAvatar(imageURL: provider.avatarURL, initials: "P", size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(provider.businessName)
                                .nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                            if let city = provider.city {
                                Text(city).nCaption1.foregroundColor(.textSecondary)
                            }
                        }
                        Spacer()
                        Image.nSymbol("chevron.right", size: 13).foregroundColor(.textTertiary)
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func scheduleCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Planification")
                .nHeadline
                .foregroundColor(.textPrimary)
            LabeledRow(icon: "calendar", label: "Début", value: booking.scheduledStartAt.nDateTimeString)
            LabeledRow(icon: "calendar.badge.checkmark", label: "Fin", value: booking.scheduledEndAt.nDateTimeString)
            if let actual = booking.actualStartAt {
                LabeledRow(icon: "play.circle", label: "Réel début", value: actual.nDateTimeString)
            }
            if let actual = booking.actualEndAt {
                LabeledRow(icon: "stop.circle", label: "Réel fin", value: actual.nDateTimeString)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func pricingCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Tarifs")
                .nHeadline
                .foregroundColor(.textPrimary)
            PriceRow(label: "Base", value: booking.pricing.basePriceXof)
            if booking.pricing.packagesPriceXof > 0 {
                PriceRow(label: "Formules", value: booking.pricing.packagesPriceXof)
            }
            if booking.pricing.addOnsPriceXof > 0 {
                PriceRow(label: "Options", value: booking.pricing.addOnsPriceXof)
            }
            if booking.pricing.travelFeeXof > 0 {
                PriceRow(label: "Déplacement", value: booking.pricing.travelFeeXof)
            }
            Divider()
            PriceRow(label: "Total", value: booking.pricing.totalAmountXof, isTotal: true)
            ForEach(booking.selectedOptions) { option in
                HStack {
                    Text(option.nameFrSnapshot)
                        .nCaption1
                        .foregroundColor(.textSecondary)
                    Spacer()
                    Text(option.priceXofSnapshot.formattedXOF())
                        .nCaption1
                        .foregroundColor(.textSecondary)
                }
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func addressCard(_ address: AddressSnapshot) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Adresse d'intervention")
                .nHeadline
                .foregroundColor(.textPrimary)
            LabeledRow(icon: "mappin", label: "Adresse", value: address.displayLine)
            if let name = address.recipientName, !name.isEmpty {
                LabeledRow(icon: "person", label: "Contact", value: name)
            }
            if let phone = address.phone, !phone.isEmpty {
                LabeledRow(icon: "phone", label: "Téléphone", value: phone)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    private func notesCard(title: String, notes: String) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text(title)
                .nHeadline
                .foregroundColor(.textPrimary)
            Text(notes)
                .nFootnote
                .foregroundColor(.textSecondary)
        }
        .padding(Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    @ViewBuilder
    private func paymentCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text("Paiement")
                .nHeadline
                .foregroundColor(.textPrimary)

            if let payment = booking.payment {
                HStack {
                    Text(payment.amountXof.formattedXOF())
                        .nHeadline
                        .foregroundColor(.textPrimary)
                    Spacer()
                    AnyStatusBadge(payment.status)
                }
                if payment.status == .succeeded, let paidAt = payment.paidAt {
                    Text("Payé le \(paidAt.nDateTimeString)")
                        .nCaption1
                        .foregroundColor(.textSecondary)
                }
                if payment.status == .failed, let reason = payment.paymentUrl, !reason.isEmpty {
                    Text(reason)
                        .nCaption1
                        .foregroundColor(.error)
                }
            } else {
                Text("Aucun paiement enregistré pour cette réservation.")
                    .nFootnote
                    .foregroundColor(.textTertiary)
            }

            paymentStateView
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    @ViewBuilder
    private var paymentStateView: some View {
        switch viewModel.paymentState {
        case .idle:
            EmptyView()
        case .openingCheckout:
            HStack(spacing: Spacing.sm) {
                ProgressView()
                Text("Ouverture de la page de paiement…").nFootnote.foregroundColor(.textSecondary)
            }
        case .polling:
            HStack(spacing: Spacing.sm) {
                ProgressView()
                Text("Vérification du paiement en cours…").nFootnote.foregroundColor(.textSecondary)
            }
        case .succeeded:
            Label("Paiement réussi !", systemImage: "checkmark.circle.fill")
                .nFootnote
                .foregroundColor(.success)
        case .failed(let message):
            Label(message, systemImage: "xmark.circle.fill")
                .nFootnote
                .foregroundColor(.error)
        case .unavailable(let message):
            HStack(spacing: Spacing.sm) {
                Image.nSymbol("info.circle.fill", size: 16)
                Text(message)
                    .nCaption1
            }
            .foregroundColor(.textSecondary)
            .padding(Spacing.sm)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surfaceHover)
            .nClip(CornerRadius.sm)
        }
    }

    private func reviewCard(_ booking: Booking) -> some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Laisser un avis")
                .nHeadline
                .foregroundColor(.textPrimary)
            RatingInput(rating: $viewModel.reviewRating)
            NatchTextField(title: "Titre (facultatif)", text: $viewModel.reviewTitle, placeholder: "Votre expérience en un mot…")
            VStack(alignment: .leading, spacing: Spacing.xs) {
                Text("Commentaire (facultatif)").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                TextEditor(text: $viewModel.reviewComment)
                    .frame(height: 90)
                    .padding(8)
                    .background(Color.surface)
                    .nClip(CornerRadius.sm)
                    .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
            }
            if let error = viewModel.reviewError {
                ErrorBanner(message: error.errorDescription ?? "Erreur")
            }
            NatchButton(
                "Publier mon avis",
                isLoading: viewModel.isSubmittingReview,
                action: { Task { await viewModel.submitReview() } }
            )
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }

    @ViewBuilder
    private func actionsCard(_ booking: Booking) -> some View {
        // Customer actions
        if booking.isCustomer {
            VStack(spacing: Spacing.sm) {
                if booking.status == .accepted {
                    NatchButton(
                        "Payer \(booking.pricing.totalAmountXof.formattedXOF())",
                        systemImage: "creditcard",
                        isLoading: viewModel.isPaying
                    ) {
                        Task { await viewModel.pay() }
                    }
                }
                if booking.status.canCancel {
                    NatchButton("Annuler la réservation", style: .secondary, action: { showCancelSheet = true })
                }
                if booking.status == .confirmed || booking.status == .inProgress {
                    NatchButton("Signaler un problème", style: .ghost, action: { showDisputeSheet = true })
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.md)
        }

        // Provider actions
        if booking.isProviderViewer {
            VStack(spacing: Spacing.sm) {
                if booking.status == .pending {
                    NatchButton("Accepter", systemImage: "checkmark.circle", isLoading: viewModel.isActing) {
                        Task { await viewModel.accept() }
                    }
                    NatchButton("Refuser", style: .destructive, action: { showRejectSheet = true })
                }
                if booking.status == .confirmed {
                    NatchButton("Démarrer la prestation", systemImage: "play.circle", isLoading: viewModel.isActing) {
                        Task { await viewModel.start() }
                    }
                }
                if booking.status == .inProgress {
                    NatchButton("Terminer la prestation", systemImage: "flag.checkered", isLoading: viewModel.isActing) {
                        Task { await viewModel.complete() }
                    }
                }
                if booking.status == .pending || booking.status == .accepted || booking.status == .confirmed {
                    NatchButton("Annuler", style: .ghost, action: { showCancelSheet = true })
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.md)
        }
    }

    @ViewBuilder
    private func historyCard(_ booking: Booking) -> some View {
        if !booking.statusHistory.isEmpty {
            VStack(alignment: .leading, spacing: Spacing.sm) {
                Text("Historique")
                    .nHeadline
                    .foregroundColor(.textPrimary)
                ForEach(booking.statusHistory.reversed()) { entry in
                    HStack(spacing: Spacing.sm) {
                        Circle()
                            .fill(Color.brand)
                            .frame(width: 8, height: 8)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 4) {
                                if let from = entry.fromStatus {
                                    Text(from).nCaption2.foregroundColor(.textTertiary)
                                    Image.nSymbol("arrow.right", size: 10).foregroundColor(.textTertiary)
                                }
                                Text(entry.toStatus)
                                    .nCaption2
                                    .fontWeight(.medium)
                                    .foregroundColor(.textPrimary)
                            }
                            if let reason = entry.reason, !reason.isEmpty {
                                Text(reason).nCaption2.foregroundColor(.textSecondary)
                            }
                        }
                        Spacer()
                        Text(entry.createdAt.nRelativeString)
                            .nCaption2
                            .foregroundColor(.textTertiary)
                    }
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.md)
        }
    }

    // MARK: - Sheets

    private func reasonSheet(
        title: String,
        placeholder: String,
        text: Binding<String>,
        onConfirm: @escaping () -> Void
    ) -> some View {
        NavigationStack {
            VStack(spacing: Spacing.lg) {
                TextEditor(text: text)
                    .frame(height: 120)
                    .padding(8)
                    .background(Color.surface)
                    .nClip(CornerRadius.sm)
                    .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                    .overlay(alignment: .topLeading) {
                        if text.wrappedValue.isEmpty {
                            Text(placeholder)
                                .nBody
                                .foregroundColor(.textTertiary)
                                .padding(.top, 16)
                                .padding(.leading, 16)
                                .allowsHitTesting(false)
                        }
                    }
                NatchButton("Confirmer", action: onConfirm)
                Spacer()
            }
            .padding(Spacing.screenPadding)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private var disputeSheet: some View {
        NavigationStack {
            VStack(spacing: Spacing.lg) {
                NatchTextField(title: "Motif", text: $disputeReason, placeholder: "Décrivez le problème…")
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text("Détails (facultatif)").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                    TextEditor(text: $disputeDescription)
                        .frame(height: 100)
                        .padding(8)
                        .background(Color.surface)
                        .nClip(CornerRadius.sm)
                        .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                }
                NatchButton(
                    "Ouvrir un litige",
                    style: .destructive,
                    isLoading: viewModel.isActing,
                    isDisabled: disputeReason.nIsBlank
                ) {
                    Task {
                        await viewModel.openDispute(
                            reason: disputeReason.nTrimmed,
                            description: disputeDescription.nTrimmed.isEmpty ? nil : disputeDescription.nTrimmed
                        )
                        showDisputeSheet = false
                    }
                }
                Spacer()
            }
            .padding(Spacing.screenPadding)
            .navigationTitle("Signaler un problème")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}