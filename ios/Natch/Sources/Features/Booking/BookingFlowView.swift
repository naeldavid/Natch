import SwiftUI

@MainActor
final class BookingFlowViewModel: ObservableObject {
    enum Step: Int, CaseIterable {
        case options, dateTime, address, review, done
    }

    @Published var step: Step = .options
    @Published var service: ServiceDetail?
    @Published var selectedPackageId: String?
    @Published var selectedAddOnIds: Set<String> = []

    @Published var selectedDate: Date = {
        var components = DateComponents()
        components.day = 1
        return Calendar.current.date(byAdding: components, to: Date()) ?? Date()
    }()
    @Published var slots: [AvailabilitySlot] = []
    @Published var selectedSlot: AvailabilitySlot?
    @Published var isLoadingSlots = false

    @Published var addressLine1 = ""
    @Published var addressLine2 = ""
    @Published var city = ""
    @Published var recipientName = ""
    @Published var phone = ""
    @Published var notes = ""

    @Published var isLoading = false
    @Published var isCreating = false
    @Published var error: APIError?
    @Published var createdBooking: Booking?

    /// Stable idempotency key for this booking attempt (regenerated only on retry).
    private let idempotencyKey = UUID().uuidString

    let container: ServiceContainer
    let serviceId: String

    init(serviceId: String, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
        self.container = container
    }

    // MARK: - Price estimate (server is authoritative; this is a preview)

    var packagePrice: Int {
        guard let id = selectedPackageId else { return 0 }
        return service?.packages.first(where: { $0.id == id })?.priceXof ?? 0
    }

    var addOnsPrice: Int {
        service?.addOns.filter { selectedAddOnIds.contains($0.id) }.reduce(0) { $0 + $1.priceXof } ?? 0
    }

    var travelFee: Int {
        service?.locations.first(where: { $0.isPrimary })?.travelFeeXof ?? 0
    }

    var estimatedTotal: Int {
        (service?.basePriceXof ?? 0) + packagePrice + addOnsPrice + travelFee
    }

    // MARK: - Loading

    func load() async {
        isLoading = true
        error = nil
        defer { isLoading = false }
        do {
            service = try await container.catalog.serviceDetail(serviceId)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    // MARK: - Slots

    func loadSlots() async {
        guard let service else { return }
        isLoadingSlots = true
        defer { isLoadingSlots = false }
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .iso8601)
        formatter.dateFormat = "yyyy-MM-dd"
        formatter.timeZone = TimeZone(identifier: "Africa/Dakar")
        let day = formatter.string(from: selectedDate)
        do {
            slots = try await container.catalog.slots(serviceId: service.id, from: day, to: day)
            selectedSlot = nil
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    // MARK: - Navigation between steps

    func canAdvance() -> Bool {
        switch step {
        case .options: return true
        case .dateTime: return selectedSlot != nil
        case .address: return true
        case .review, .done: return false
        }
    }

    func next() {
        guard let index = Step.allCases.firstIndex(of: step), index + 1 < Step.allCases.count else { return }
        step = Step.allCases[index + 1]
        if step == .dateTime && slots.isEmpty {
            Task { await loadSlots() }
        }
    }

    func back() {
        guard let index = Step.allCases.firstIndex(of: step), index > 0 else { return }
        step = Step.allCases[index - 1]
    }

    // MARK: - Create booking

    func createBooking() async {
        guard let service, let slot = selectedSlot else { return }
        isCreating = true
        error = nil
        defer { isCreating = false }

        let address = AddressSnapshot(
            addressLine1: addressLine1.isEmpty ? nil : addressLine1,
            addressLine2: addressLine2.isEmpty ? nil : addressLine2,
            city: city.isEmpty ? nil : city,
            region: nil,
            recipientName: recipientName.isEmpty ? nil : recipientName,
            phone: phone.isEmpty ? nil : phone,
            latitude: nil,
            longitude: nil
        )

        let input = CreateBookingInput(
            serviceId: service.id,
            scheduledStart: ISO8601DateFormatter().string(from: slot.slotStart),
            packageIds: selectedPackageId.map { [$0] },
            addOnIds: selectedAddOnIds.isEmpty ? nil : Array(selectedAddOnIds),
            address: (address.addressLine1 == nil && address.city == nil) ? nil : address,
            customerNotes: notes.isEmpty ? nil : notes
        )

        do {
            createdBooking = try await container.bookings.create(input, idempotencyKey: idempotencyKey)
            step = .done
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

// MARK: - Booking flow view

struct BookingFlowView: View {
    @EnvironmentObject private var container: ServiceContainer
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: BookingFlowViewModel

    let serviceId: String

    init(serviceId: String, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
        _viewModel = StateObject(wrappedValue: BookingFlowViewModel(serviceId: serviceId, container: container))
    }

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isLoading && viewModel.service == nil {
                    LoadingState()
                } else if let error = viewModel.error, viewModel.service == nil {
                    ErrorState(error: error) { Task { await viewModel.load() } }
                } else if let service = viewModel.service {
                    stepContent(service)
                }
            }
            .background(Color.background.ignoresSafeArea())
            .navigationTitle(navigationTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if viewModel.step != .done {
                        Button("Fermer") { dismiss() }
                    }
                }
            }
            .task { await viewModel.load() }
        }
    }

    private var navigationTitle: String {
        viewModel.step == .done ? "Réservation envoyée" : "Réserver"
    }

    @ViewBuilder
    private func stepContent(_ service: ServiceDetail) -> some View {
        VStack {
            if viewModel.step != .done {
                stepIndicator
            }
            ScrollView {
                VStack(alignment: .leading, spacing: Spacing.lg) {
                    switch viewModel.step {
                    case .options: optionsStep(service)
                    case .dateTime: dateTimeStep
                    case .address: addressStep
                    case .review: reviewStep(service)
                    case .done: doneStep
                    }
                }
                .padding(Spacing.screenPadding)
                .padding(.bottom, Spacing.xxl)
            }
            if viewModel.step != .done {
                bottomBar(service)
            }
        }
    }

    private var stepIndicator: some View {
        HStack(spacing: Spacing.xs) {
            ForEach(BookingFlowViewModel.Step.allCases.prefix(4), id: \.self) { step in
                Capsule()
                    .fill(step.rawValue <= viewModel.step.rawValue ? Color.brand : Color.border)
                    .frame(height: 4)
            }
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.top, Spacing.sm)
    }

    // MARK: Steps

    private func optionsStep(_ service: ServiceDetail) -> some View {
        VStack(alignment: .leading, spacing: Spacing.lg) {
            serviceSummary(service)

            if !service.packages.isEmpty {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("Choisissez une formule").nHeadline.foregroundColor(.textPrimary)
                    ForEach(service.packages) { pkg in
                        SelectableRow(
                            title: pkg.nameFr,
                            subtitle: pkg.descriptionFr,
                            price: pkg.priceXof,
                            isSelected: viewModel.selectedPackageId == pkg.id
                        ) {
                            viewModel.selectedPackageId = viewModel.selectedPackageId == pkg.id ? nil : pkg.id
                        }
                    }
                }
            }

            if !service.addOns.isEmpty {
                VStack(alignment: .leading, spacing: Spacing.sm) {
                    Text("Options (facultatif)").nHeadline.foregroundColor(.textPrimary)
                    ForEach(service.addOns) { addOn in
                        SelectableRow(
                            title: addOn.nameFr,
                            subtitle: addOn.descriptionFr,
                            price: addOn.priceXof,
                            isSelected: viewModel.selectedAddOnIds.contains(addOn.id)
                        ) {
                            if viewModel.selectedAddOnIds.contains(addOn.id) {
                                viewModel.selectedAddOnIds.remove(addOn.id)
                            } else {
                                viewModel.selectedAddOnIds.insert(addOn.id)
                            }
                        }
                    }
                }
            }
        }
    }

    private var dateTimeStep: some View {
        VStack(alignment: .leading, spacing: Spacing.lg) {
            DatePicker("Date", selection: $viewModel.selectedDate, in: Date()..., displayedComponents: .date)
                .datePickerStyle(.compact)
                .onChange(of: viewModel.selectedDate) { _, _ in
                    Task { await viewModel.loadSlots() }
                }

            Text("Créneaux disponibles").nHeadline.foregroundColor(.textPrimary)

            if viewModel.isLoadingSlots {
                LoadingState(label: "Chargement des créneaux…")
                    .frame(height: 120)
            } else if viewModel.slots.isEmpty {
                EmptyState(
                    title: "Aucun créneau",
                    description: "Ce prestataire n'a pas de disponibilité à cette date. Essayez une autre date.",
                    systemImage: "calendar.badge.exclamationmark"
                )
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: Spacing.sm)], spacing: Spacing.sm) {
                    ForEach(viewModel.slots) { slot in
                        SlotChip(
                            slot: slot,
                            isSelected: viewModel.selectedSlot?.id == slot.id
                        ) {
                            viewModel.selectedSlot = slot
                        }
                    }
                }
            }
        }
    }

    private var addressStep: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Adresse d'intervention").nHeadline.foregroundColor(.textPrimary)
            NatchTextField(title: "Adresse", text: $viewModel.addressLine1, placeholder: "Rue, quartier…")
            NatchTextField(title: "Complément", text: $viewModel.addressLine2, placeholder: "Appartement, étage… (facultatif)")
            NatchTextField(title: "Ville", text: $viewModel.city, placeholder: "Dakar")
            NatchTextField(title: "Nom du contact", text: $viewModel.recipientName, placeholder: "Facultatif")
            NatchTextField(title: "Téléphone", text: $viewModel.phone, placeholder: "+221 …", keyboard: .phonePad)
            VStack(alignment: .leading, spacing: Spacing.xs) {
                Text("Notes pour le prestataire").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                TextEditor(text: $viewModel.notes)
                    .frame(height: 100)
                    .padding(8)
                    .background(Color.surface)
                    .nClip(CornerRadius.sm)
                    .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
            }
        }
    }

    private func reviewStep(_ service: ServiceDetail) -> some View {
        VStack(alignment: .leading, spacing: Spacing.lg) {
            serviceSummary(service)

            if let slot = viewModel.selectedSlot {
                LabeledRow(icon: "calendar", label: "Date", value: slot.slotStart.nDateTimeString)
            }
            if !viewModel.addressLine1.isEmpty {
                LabeledRow(icon: "mappin", label: "Adresse", value: viewModel.addressLine1)
            }
            if !viewModel.notes.isEmpty {
                LabeledRow(icon: "note.text", label: "Notes", value: viewModel.notes)
            }

            VStack(spacing: Spacing.sm) {
                Text("Récapitulatif du prix").nHeadline.foregroundColor(.textPrimary)
                PriceRow(label: "Service", value: service.basePriceXof)
                if viewModel.packagePrice > 0 {
                    PriceRow(label: "Formule", value: viewModel.packagePrice)
                }
                if viewModel.addOnsPrice > 0 {
                    PriceRow(label: "Options", value: viewModel.addOnsPrice)
                }
                if viewModel.travelFee > 0 {
                    PriceRow(label: "Déplacement", value: viewModel.travelFee)
                }
                Divider()
                PriceRow(label: "Total estimé", value: viewModel.estimatedTotal, isTotal: true)
                Text("Le montant final est confirmé par le prestataire.")
                    .nCaption1.foregroundColor(.textTertiary)
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .nClip(CornerRadius.md)

            if let error = viewModel.error {
                ErrorBanner(message: error.errorDescription ?? "Erreur")
            }
        }
    }

    private var doneStep: some View {
        VStack(spacing: Spacing.lg) {
            Image.nSymbol("checkmark.circle.fill", size: 72)
                .foregroundColor(.success)
            Text("Demande envoyée !")
                .font(.nTitle1).foregroundColor(.textPrimary)
            Text("Votre demande de réservation a été envoyée au prestataire. Vous serez notifié lorsqu'elle sera acceptée, puis vous pourrez procéder au paiement.")
                .nBody.foregroundColor(.textSecondary)
                .multilineTextAlignment(.center)
            if let booking = viewModel.createdBooking {
                VStack(spacing: Spacing.xs) {
                    Text("Réservation \(booking.bookingNumber)")
                        .nHeadline.foregroundColor(.textPrimary)
                    AnyStatusBadge(booking.status)
                }
                .padding(Spacing.md)
                .background(Color.surface)
                .nClip(CornerRadius.md)
            }
            NatchButton("Voir mes réservations", style: .secondary) {
                dismiss()
            }
        }
        .padding(Spacing.xxl)
    }

    // MARK: Shared subviews

    private func serviceSummary(_ service: ServiceDetail) -> some View {
        HStack(spacing: Spacing.md) {
            AsyncImage(url: service.primaryImageURL) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFill()
                } else {
                    Color.surfaceHover
                }
            }
            .frame(width: 64, height: 64)
            .clipShape(RoundedRectangle(cornerRadius: CornerRadius.sm))
            VStack(alignment: .leading, spacing: 2) {
                Text(service.titleFr).nSubheadline.fontWeight(.semibold).foregroundColor(.textPrimary).lineLimit(2)
                if let provider = service.provider {
                    Text(provider.businessName).nCaption1.foregroundColor(.textSecondary)
                }
            }
            Spacer()
        }
    }

    private func bottomBar(_ service: ServiceDetail) -> some View {
        HStack(spacing: Spacing.md) {
            if viewModel.step != .options {
                NatchButton("Retour", style: .secondary, action: viewModel.back)
            }
            if viewModel.step == .review {
                NatchButton(
                    "Confirmer",
                    isLoading: viewModel.isCreating,
                    action: { Task { await viewModel.createBooking() } }
                )
            } else {
                NatchButton("Continuer", action: viewModel.next)
                    .disabled(!viewModel.canAdvance())
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.lg, corners: [.topLeft, .topRight])
        .nElevation3()
    }
}

// MARK: - Helper subviews

struct SelectableRow: View {
    let title: String
    let subtitle: String?
    let price: Int
    let isSelected: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).nSubheadline.fontWeight(.medium).foregroundColor(.textPrimary)
                    if let subtitle, !subtitle.isEmpty {
                        Text(subtitle).nCaption1.foregroundColor(.textSecondary)
                    }
                }
                Spacer()
                Text(price.formattedXOF()).nHeadline.foregroundColor(.brand)
                Image.nSymbol(isSelected ? "checkmark.circle.fill" : "circle", size: 20)
                    .foregroundColor(isSelected ? .brand : .textTertiary)
            }
            .padding(Spacing.md)
            .background(isSelected ? Color.brandLight : Color.surface)
            .nClip(CornerRadius.sm)
            .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(isSelected ? Color.brand : Color.border, lineWidth: isSelected ? 1.5 : 1))
        }
        .buttonStyle(.plain)
    }
}

struct SlotChip: View {
    let slot: AvailabilitySlot
    let isSelected: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            Text(slot.slotStart.nTimeString)
                .nSubheadline
                .fontWeight(isSelected ? .semibold : .regular)
                .foregroundColor(isSelected ? .textInverse : .textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, Spacing.sm)
                .background(isSelected ? Color.brand : Color.surface)
                .nClip(CornerRadius.sm)
                .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(isSelected ? Color.clear : Color.border, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

struct LabeledRow: View {
    let icon: String
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: Spacing.sm) {
            Image.nSymbol(icon, size: 16).foregroundColor(.brand)
            Text(label).nFootnote.foregroundColor(.textSecondary)
            Spacer()
            Text(value).nFootnote.foregroundColor(.textPrimary).multilineTextAlignment(.trailing)
        }
    }
}

struct PriceRow: View {
    let label: String
    let value: Int
    var isTotal = false

    var body: some View {
        HStack {
            Text(label)
                .font(isTotal ? .nHeadline : .nFootnote)
                .foregroundColor(isTotal ? .textPrimary : .textSecondary)
            Spacer()
            Text(value.formattedXOF())
                .font(isTotal ? .nTitle3 : .nFootnote)
                .fontWeight(isTotal ? .bold : .regular)
                .foregroundColor(isTotal ? .brand : .textPrimary)
        }
    }
}