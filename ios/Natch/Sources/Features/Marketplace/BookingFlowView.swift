import SwiftUI

struct BookingFlowView: View {
    let service: Service
    let initialStep: AppRouter.BookingFlowStep
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @State private var currentStep: AppRouter.BookingFlowStep
    @State private var selectedOptions: Set<String> = []
    @State private var selectedDate = Date()
    @State private var selectedTimeSlot: TimeSlot?
    @State private var selectedAddress: Address?
    @State private var customerNotes = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var paymentIntent: ClientPaymentIntent?
    @State private var showingPayment = false
    @State private var showingConfirmation = false
    @State private var createdBooking: Booking?
    
    init(service: Service, initialStep: AppRouter.BookingFlowStep) {
        self.service = service
        self.initialStep = initialStep
        _currentStep = State(initialValue: initialStep)
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                VStack(spacing: 0) {
                    // Progress indicator
                    BookingProgressView(currentStep: currentStep)
                        .padding(.horizontal, Spacing.screenPadding)
                        .padding(.vertical, Spacing.md)
                    
                    // Step content
                    ScrollView {
                        VStack(spacing: Spacing.xl) {
                            switch currentStep {
                            case .selectOptions:
                                OptionsSelectionStep(
                                    service: service,
                                    selectedOptions: $selectedOptions
                                )
                            case .selectDateTime:
                                DateTimeSelectionStep(
                                    service: service,
                                    selectedDate: $selectedDate,
                                    selectedTimeSlot: $selectedTimeSlot
                                )
                            case .selectAddress:
                                AddressSelectionStep(
                                    selectedAddress: $selectedAddress,
                                    customerNotes: $customerNotes
                                )
                            case .review:
                                ReviewStep(
                                    service: service,
                                    selectedOptions: selectedOptions,
                                    selectedDate: selectedDate,
                                    selectedTimeSlot: selectedTimeSlot,
                                    selectedAddress: selectedAddress,
                                    customerNotes: customerNotes,
                                    onConfirm: { proceedToPayment() }
                                )
                            case .payment:
                                PaymentStep(
                                    service: service,
                                    totalAmount: calculateTotal(),
                                    onPaymentComplete: { booking in
                                        createdBooking = booking
                                        showingConfirmation = true
                                    }
                                )
                            case .confirmation:
                                ConfirmationStep(booking: createdBooking)
                            }
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                        .padding(.bottom, Spacing.huge)
                    }
                    
                    // Navigation buttons
                    BookingNavigationButtons(
                        currentStep: currentStep,
                        canProceed: canProceed,
                        onBack: goBack,
                        onNext: goNext
                    )
                    .padding(.horizontal, Spacing.screenPadding)
                    .padding(.vertical, Spacing.lg)
                    .background(Color.surface)
                }
            }
            .navigationTitle("Réservation")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") {
                        router.dismissFullScreen()
                    }
                }
            }
            .loadingOverlay(isLoading)
            .errorAlert($errorMessage)
        }
        .onAppear {
            // Pre-load address if available
            if let defaultAddress = container.profileService.addresses.first(where: { $0.isDefault }) {
                selectedAddress = defaultAddress
            }
        }
    }
    
    private var canProceed: Bool {
        switch currentStep {
        case .selectOptions:
            // Options are optional for most services
            return true
        case .selectDateTime:
            return selectedTimeSlot != nil
        case .selectAddress:
            return selectedAddress != nil
        case .review:
            return true
        case .payment:
            return paymentIntent != nil
        case .confirmation:
            return false
        }
    }
    
    private func goBack() {
        withAnimation {
            switch currentStep {
            case .selectDateTime:
                currentStep = .selectOptions
            case .selectAddress:
                currentStep = .selectDateTime
            case .review:
                currentStep = .selectAddress
            case .payment:
                currentStep = .review
            case .confirmation:
                break
            case .selectOptions:
                router.dismissFullScreen()
            }
        }
    }
    
    private func goNext() {
        withAnimation {
            switch currentStep {
            case .selectOptions:
                currentStep = .selectDateTime
            case .selectDateTime:
                currentStep = .selectAddress
            case .selectAddress:
                currentStep = .review
            case .review:
                proceedToPayment()
            case .payment:
                break
            case .confirmation:
                break
            }
        }
    }
    
    private func proceedToPayment() {
        Task {
            isLoading = true
            errorMessage = nil
            
            do {
                // Create booking request
                let request = CreateBookingRequest(
                    serviceId: service.id,
                    scheduledStartAt: combineDateAndTime(selectedDate, selectedTimeSlot!),
                    addressId: selectedAddress?.id,
                    address: selectedAddress.map { addr in
                        AddressRequest(
                            label: addr.label,
                            recipientName: addr.recipientName,
                            phone: addr.phone,
                            addressLine1: addr.addressLine1,
                            addressLine2: addr.addressLine2,
                            city: addr.city,
                            region: addr.region,
                            postalCode: addr.postalCode,
                            country: addr.country,
                            latitude: addr.latitude,
                            longitude: addr.longitude
                        )
                    },
                    customerNotes: customerNotes.isEmpty ? nil : customerNotes,
                    selectedOptions: Array(selectedOptions),
                    idempotencyKey: UUID().uuidString
                )
                
                let response = try await container.bookingService.createBooking(request)
                
                // Create payment intent
                paymentIntent = try await container.bookingService.createPaymentIntent(
                    bookingId: response.booking.id,
                    paymentMethod: .card // Would be selected by user
                )
                
                currentStep = .payment
            } catch {
                errorMessage = error.localizedDescription
            }
            
            isLoading = false
        }
    }
    
    private func calculateTotal() -> Int {
        var total = service.basePriceXof
        for optionId in selectedOptions {
            if let option = service.options?.first(where: { $0.id == optionId }) {
                total += option.additionalPriceXof
            }
        }
        // Add travel fee if applicable
        if let location = service.locations?.first,
           location.locationType == .providerTravels {
            total += location.travelFeeXof
        }
        return total
    }
    
    private func combineDateAndTime(_ date: Date, _ timeSlot: TimeSlot) -> Date {
        var components = Calendar.current.dateComponents([.year, .month, .day], from: date)
        let timeComponents = Calendar.current.dateComponents([.hour, .minute], from: timeSlot.startTime)
        components.hour = timeComponents.hour
        components.minute = timeComponents.minute
        return Calendar.current.date(from: components)!
    }
}

struct BookingProgressView: View {
    let currentStep: AppRouter.BookingFlowStep
    
    private let steps: [AppRouter.BookingFlowStep] = [
        .selectOptions, .selectDateTime, .selectAddress, .review, .payment, .confirmation
    ]
    
    private let stepLabels = [
        "Options", "Date/Heure", "Adresse", "Récapitulatif", "Paiement", "Confirmation"
    ]
    
    var body: some View {
        HStack(spacing: 0) {
            ForEach(steps.indices, id: \.self) { index in
                let step = steps[index]
                let isActive = steps.firstIndex(of: currentStep) ?? 0 >= index
                let isCurrent = step == currentStep
                
                VStack(spacing: Spacing.xs) {
                    // Circle
                    ZStack {
                        Circle()
                            .stroke(isActive ? Color.primary : Color.border, lineWidth: 2)
                            .frame(width: 24, height: 24)
                        
                        if isActive {
                            Circle()
                                .fill(isCurrent ? Color.primary : Color.success)
                                .frame(width: 16, height: 16)
                        }
                    }
                    
                    // Line
                    if index < steps.count - 1 {
                        Rectangle()
                            .fill(isActive && !isCurrent ? Color.primary : Color.border)
                            .frame(height: 2)
                            .frame(maxWidth: .infinity)
                            .padding(.horizontal, Spacing.sm)
                    }
                    
                    // Label
                    Text(stepLabels[index])
                        .font(.system(size: 10, weight: isCurrent ? .semibold : .regular))
                        .foregroundColor(isCurrent ? .primary : .textTertiary)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity)
            }
        }
        .padding(.vertical, Spacing.md)
    }
}

struct BookingNavigationButtons: View {
    let currentStep: AppRouter.BookingFlowStep
    let canProceed: Bool
    let onBack: () -> Void
    let onNext: () -> Void
    
    var body: some View {
        HStack(spacing: Spacing.md) {
            if currentStep != .selectOptions && currentStep != .confirmation {
                Button(action: onBack) {
                    HStack(spacing: Spacing.xs) {
                        Image.system(AppIcon.chevronLeft, size: IconSize.sm)
                        Text("Retour")
                    }
                }
                .secondaryButton()
                
                Spacer()
                
                if currentStep != .confirmation {
                    Button(action: onNext) {
                        HStack(spacing: Spacing.xs) {
                            Text(currentStep == .payment ? "Payer" : "Suivant")
                            if currentStep != .payment {
                                Image.system(AppIcon.chevronRight, size: IconSize.sm)
                            }
                        }
                    }
                    .primaryButton(isDisabled: !canProceed)
                }
            }
        }
    }
}

// MARK: - Step Views

struct OptionsSelectionStep: View {
    let service: Service
    @Binding var selectedOptions: Set<String>
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Choisir les options")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Text("Personnalisez votre service")
                .nBody()
                .foregroundColor(.textSecondary)
            
            if let options = service.options, !options.isEmpty {
                ForEach(options) { option in
                    OptionRow(
                        option: option,
                        isSelected: selectedOptions.contains(option.id),
                        onToggle: {
                            if selectedOptions.contains(option.id) {
                                selectedOptions.remove(option.id)
                            } else {
                                selectedOptions.insert(option.id)
                            }
                        }
                    )
                }
            } else {
                EmptyState(
                    icon: AppIcon.checkmark,
                    title: "Aucune option disponible",
                    message: "Ce service ne propose pas d'options supplémentaires"
                )
            }
        }
    }
}

struct OptionRow: View {
    let option: ServiceOption
    let isSelected: Bool
    let onToggle: () -> Void
    
    var body: some View {
        Button(action: onToggle) {
            HStack(spacing: Spacing.md) {
                // Checkbox
                ZStack {
                    RoundedRectangle(cornerRadius: CornerRadius.xs)
                        .stroke(isSelected ? Color.primary : Color.border, lineWidth: 2)
                        .frame(width: 24, height: 24)
                    
                    if isSelected {
                        Image.system(AppIcon.checkmark, size: IconSize.sm)
                            .foregroundColor(.textInverse)
                            .frame(width: 24, height: 24)
                            .background(Color.primary)
                            .cornerRadius(CornerRadius.xs)
                    }
                }
                
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    HStack {
                        Text(option.nameFr)
                            .nSubheadline()
                            .fontWeight(.medium)
                            .foregroundColor(.textPrimary)
                        
                        if option.isRequired {
                            Text("Requis")
                                .nCaption2()
                                .foregroundColor(.error)
                                .padding(.horizontal, Spacing.sm)
                                .padding(.vertical, Spacing.xs)
                                .background(Color.errorLight)
                                .cornerRadius(CornerRadius.full)
                        }
                    }
                    
                    if let description = option.descriptionFr {
                        Text(description)
                            .nCaption1()
                            .foregroundColor(.textTertiary)
                    }
                    
                    Spacer()
                    
                    VStack(alignment: .trailing, spacing: 0) {
                        if option.additionalPriceXof > 0 {
                            Text("+ \(option.formattedAdditionalPrice)")
                                .nSubheadline()
                                .fontWeight(.semibold)
                                .foregroundColor(.textPrimary)
                        } else {
                            Text("Inclus")
                                .nSubheadline()
                                .foregroundColor(.success)
                        }
                    }
                }
                .padding(Spacing.md)
                .background(isSelected ? Color.primaryLight : Color.surface)
                .cornerRadius(CornerRadius.md)
                .overlay(
                    RoundedRectangle(cornerRadius: CornerRadius.md)
                        .stroke(isSelected ? Color.primary : Color.border, lineWidth: isSelected ? 2 : 1)
                )
            }
            .buttonStyle(PlainButtonStyle())
        }
    }
}

struct DateTimeSelectionStep: View {
    let service: Service
    @Binding var selectedDate: Date
    @Binding var selectedTimeSlot: TimeSlot?
    @State private var availableSlots: [TimeSlot] = []
    @State private var isLoadingSlots = false
    @State private var showingCalendar = false
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Choisir la date et l'heure")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Text("Sélectionnez un créneau disponible")
                .nBody()
                .foregroundColor(.textSecondary)
            
            // Date picker
            VStack(alignment: .leading, spacing: Spacing.sm) {
                Text("Date")
                    .nCaption1()
                    .foregroundColor(.textSecondary)
                
                DatePicker(
                    "",
                    selection: $selectedDate,
                    in: Date()...Calendar.current.date(byAdding: .day, value: 90, to: Date())!,
                    displayedComponents: .date
                )
                .datePickerStyle(.graphical)
                .tint(.primary)
                .onChange(of: selectedDate) { _, _ in
                    selectedTimeSlot = nil
                    loadSlots()
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
            
            // Time slots
            VStack(alignment: .leading, spacing: Spacing.sm) {
                Text("Heure")
                    .nCaption1()
                    .foregroundColor(.textSecondary)
                
                if isLoadingSlots {
                    HStack {
                        Spacer()
                        ProgressView()
                        Spacer()
                    }
                    .padding(.vertical, Spacing.xl)
                } else if availableSlots.isEmpty {
                    EmptyState(
                        icon: AppIcon.clock,
                        title: "Aucun créneau disponible",
                        message: "Essayez une autre date"
                    )
                } else {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.sm) {
                        ForEach(availableSlots) { slot in
                            TimeSlotButton(
                                slot: slot,
                                isSelected: selectedTimeSlot?.id == slot.id,
                                onTap: { selectedTimeSlot = slot }
                            )
                        }
                    }
                }
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
        }
    }
    
    private func loadSlots() {
        isLoadingSlots = true
        // In real implementation, call bookingService.getAvailableSlots
        // For now, mock data
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            let formatter = DateFormatter()
            formatter.dateFormat = "HH:mm"
            
            availableSlots = [
                TimeSlot(id: "1", startTime: formatter.date(from: "09:00")!, endTime: formatter.date(from: "10:00")!, isAvailable: true),
                TimeSlot(id: "2", startTime: formatter.date(from: "10:00")!, endTime: formatter.date(from: "11:00")!, isAvailable: true),
                TimeSlot(id: "3", startTime: formatter.date(from: "11:00")!, endTime: formatter.date(from: "12:00")!, isAvailable: true),
                TimeSlot(id: "4", startTime: formatter.date(from: "14:00")!, endTime: formatter.date(from: "15:00")!, isAvailable: true),
                TimeSlot(id: "5", startTime: formatter.date(from: "15:00")!, endTime: formatter.date(from: "16:00")!, isAvailable: true),
                TimeSlot(id: "6", startTime: formatter.date(from: "16:00")!, endTime: formatter.date(from: "17:00")!, isAvailable: true),
            ]
            isLoadingSlots = false
        }
    }
}

struct TimeSlotButton: View {
    let slot: TimeSlot
    let isSelected: Bool
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            Text(slot.formattedTime)
                .nCallout()
                .fontWeight(.medium)
                .foregroundColor(isSelected ? .textInverse : .textPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, Spacing.md)
                .background(isSelected ? Color.primary : Color.surface)
                .cornerRadius(CornerRadius.md)
                .overlay(
                    RoundedRectangle(cornerRadius: CornerRadius.md)
                        .stroke(isSelected ? Color.primary : Color.border, lineWidth: isSelected ? 2 : 1)
                )
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct AddressSelectionStep: View {
    @EnvironmentObject var container: ServiceContainer
    @Binding var selectedAddress: Address?
    @Binding var customerNotes: String
    @State private var showingAddAddress = false
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Adresse de la prestation")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Text("Sélectionnez ou ajoutez l'adresse où le service sera effectué")
                .nBody()
                .foregroundColor(.textSecondary)
            
            // Address list
            if container.profileService.addresses.isEmpty {
                EmptyState(
                    icon: AppIcon.location,
                    title: "Aucune adresse enregistrée",
                    message: "Ajoutez votre première adresse",
                    actionTitle: "Ajouter une adresse",
                    action: { showingAddAddress = true }
                )
            } else {
                ForEach(container.profileService.addresses) { address in
                    AddressCard(
                        address: address,
                        isSelected: selectedAddress?.id == address.id,
                        onTap: { selectedAddress = address },
                        onSetDefault: {
                            Task {
                                try? await container.profileService.setDefaultAddress(address.id)
                            }
                        }
                    )
                }
                
                Button(action: { showingAddAddress = true }) {
                    HStack {
                        Image.system(AppIcon.plus, size: IconSize.sm)
                        Text("Ajouter une nouvelle adresse")
                    }
                }
                .tertiaryButton()
            }
            
            // Notes
            VStack(alignment: .leading, spacing: Spacing.sm) {
                Text("Instructions supplémentaires (optionnel)")
                    .nCaption1()
                    .foregroundColor(.textSecondary)
                
                TextField(
                    "Ex: Porte bleue, 2ème étage, interphone B...",
                    text: $customerNotes,
                    axis: .vertical
                )
                .textFieldStyle(StandardTextFieldStyle())
                .lineLimit(3...6)
            }
            .padding(Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
        }
        .sheet(isPresented: $showingAddAddress) {
            AddAddressView(onSave: { address in
                selectedAddress = address
            })
        }
    }
}

struct AddressCard: View {
    let address: Address
    let isSelected: Bool
    let onTap: () -> Void
    let onSetDefault: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: Spacing.md) {
                // Selection indicator
                ZStack {
                    Circle()
                        .stroke(isSelected ? Color.primary : Color.border, lineWidth: 2)
                        .frame(width: 24, height: 24)
                    
                    if isSelected {
                        Circle()
                            .fill(Color.primary)
                            .frame(width: 14, height: 14)
                    }
                }
                
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    HStack {
                        Text(address.shortAddress)
                            .nSubheadline()
                            .fontWeight(.medium)
                            .foregroundColor(.textPrimary)
                        
                        if address.isDefault {
                            Text("Par défaut")
                                .nCaption2()
                                .foregroundColor(.primary)
                                .padding(.horizontal, Spacing.sm)
                                .padding(.vertical, Spacing.xs)
                                .background(Color.primaryLight)
                                .cornerRadius(CornerRadius.full)
                        }
                    }
                    
                    Text(address.formattedAddress)
                        .nCaption1()
                        .foregroundColor(.textTertiary)
                        .lineLimit(2)
                }
                
                Spacer()
                
                if !address.isDefault {
                    Button(action: onSetDefault) {
                        Text("Par défaut")
                            .nCaption1()
                            .foregroundColor(.primary)
                    }
                }
            }
            .padding(Spacing.md)
            .background(isSelected ? Color.primaryLight : Color.surface)
            .cornerRadius(CornerRadius.md)
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.md)
                    .stroke(isSelected ? Color.primary : Color.border, lineWidth: isSelected ? 2 : 1)
            )
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct ReviewStep: View {
    let service: Service
    let selectedOptions: Set<String>
    let selectedDate: Date
    let selectedTimeSlot: TimeSlot?
    let selectedAddress: Address?
    let customerNotes: String
    let onConfirm: () -> Void
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Récapitulatif de la réservation")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            // Service
            ReviewSection(title: "Service") {
                HStack {
                    VStack(alignment: .leading) {
                        Text(service.titleFr)
                            .nSubheadline()
                            .fontWeight(.medium)
                        Text(service.provider?.businessName ?? "")
                            .nCaption1()
                            .foregroundColor(.textSecondary)
                    }
                    Spacer()
                    Text(service.formattedBasePrice)
                        .nSubheadline()
                        .fontWeight(.semibold)
                }
            }
            
            // Options
            if !selectedOptions.isEmpty, let options = service.options {
                ReviewSection(title: "Options") {
                    ForEach(options.filter { selectedOptions.contains($0.id) }) { option in
                        HStack {
                            Text(option.nameFr)
                                .nSubheadline()
                            Spacer()
                            if option.additionalPriceXof > 0 {
                                Text("+ \(option.formattedAdditionalPrice)")
                                    .nSubheadline()
                                    .fontWeight(.semibold)
                            } else {
                                Text("Inclus")
                                    .nSubheadline()
                                    .foregroundColor(.success)
                            }
                        }
                    }
                }
            }
            
            // Date & Time
            ReviewSection(title: "Date et heure") {
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text(selectedDate.bookingDateDisplay)
                        .nSubheadline()
                    if let slot = selectedTimeSlot {
                        Text(slot.formattedTime)
                            .nSubheadline()
                    }
                }
            }
            
            // Address
            ReviewSection(title: "Adresse") {
                if let address = selectedAddress {
                    Text(address.formattedAddress)
                        .nSubheadline()
                        .foregroundColor(.textSecondary)
                } else {
                    Text("Non sélectionnée")
                        .nSubheadline()
                        .foregroundColor(.error)
                }
            }
            
            // Notes
            if !customerNotes.isEmpty {
                ReviewSection(title: "Instructions") {
                    Text(customerNotes)
                        .nSubheadline()
                        .foregroundColor(.textSecondary)
                }
            }
            
            // Total
            VStack(spacing: Spacing.sm) {
                Divider()
                
                HStack {
                    Text("Total estimé")
                        .nHeadline()
                        .foregroundColor(.textPrimary)
                    Spacer()
                    Text(calculateTotal(service, selectedOptions).formattedXOF())
                        .nTitle2()
                        .foregroundColor(.primary)
                }
                
                Text("La commission de la plateforme (10%) est incluse dans ce montant")
                    .nCaption1()
                    .foregroundColor(.textTertiary)
                    .multilineTextAlignment(.center)
            }
            .padding(.top, Spacing.md)
            
            Button(action: onConfirm) {
                Text("Confirmer et payer")
                    .fontWeight(.semibold)
            }
            .primaryButton(size: .large)
        }
    }
    
    private func calculateTotal(_ service: Service, _ options: Set<String>) -> Int {
        var total = service.basePriceXof
        for optionId in options {
            if let option = service.options?.first(where: { $0.id == optionId }) {
                total += option.additionalPriceXof
            }
        }
        if let location = service.locations?.first,
           location.locationType == .providerTravels {
            total += location.travelFeeXof
        }
        return total
    }
}

struct ReviewSection<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Text(title)
                .nCaption1()
                .foregroundColor(.textTertiary)
            
            content
                .padding(Spacing.md)
                .background(Color.surface)
                .cornerRadius(CornerRadius.md)
        }
    }
}

struct PaymentStep: View {
    let service: Service
    let totalAmount: Int
    let onPaymentComplete: (Booking) -> Void
    @State private var selectedPaymentMethod: PaymentMethodType = .card
    @State private var isProcessing = false
    @EnvironmentObject var container: ServiceContainer
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text("Paiement sécurisé")
                .nTitle3()
                .foregroundColor(.textPrimary)
            
            Text("Montant à payer : \(totalAmount.formattedXOF())")
                .nHeadline()
                .foregroundColor(.primary)
            
            // Payment methods
            VStack(spacing: Spacing.sm) {
                ForEach(PaymentMethodType.allCases.filter { $0 != .paydunya && $0 != .bankTransfer }) { method in
                    PaymentMethodRow(
                        method: method,
                        isSelected: selectedPaymentMethod == method,
                        onTap: { selectedPaymentMethod = method }
                    )
                }
            }
            
            // Security notice
            HStack(spacing: Spacing.sm) {
                Image.system("lock.fill", size: IconSize.sm)
                    .foregroundColor(.success)
                Text("Paiement sécurisé par PayDunya. Vos données bancaires ne sont jamais stockées.")
                    .nCaption1()
                    .foregroundColor(.textSecondary)
            }
            .padding(Spacing.md)
            .background(Color.successLight)
            .cornerRadius(CornerRadius.md)
            
            Spacer()
            
            Button(action: processPayment) {
                if isProcessing {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: .textInverse))
                } else {
                    Text("Payer \(totalAmount.formattedXOF())")
                        .fontWeight(.semibold)
                }
            }
            .primaryButton(isLoading: isProcessing, size: .large)
        }
    }
    
    private func processPayment() {
        isProcessing = true
        // In real implementation, present PayDunya payment sheet
        // For now, mock success
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            isProcessing = false
            // Would create booking and navigate to confirmation
        }
    }
}

struct PaymentMethodRow: View {
    let method: PaymentMethodType
    let isSelected: Bool
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: Spacing.md) {
                // Selection
                ZStack {
                    Circle()
                        .stroke(isSelected ? Color.primary : Color.border, lineWidth: 2)
                        .frame(width: 24, height: 24)
                    
                    if isSelected {
                        Circle()
                            .fill(Color.primary)
                            .frame(width: 14, height: 14)
                    }
                }
                
                Image.system(method.icon, size: IconSize.md)
                    .foregroundColor(isSelected ? .primary : .textSecondary)
                    .frame(width: 28)
                
                Text(method.displayName)
                    .nBody()
                    .foregroundColor(.textPrimary)
                
                Spacer()
            }
            .padding(Spacing.md)
            .background(isSelected ? Color.primaryLight : Color.surface)
            .cornerRadius(CornerRadius.md)
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.md)
                    .stroke(isSelected ? Color.primary : Color.border, lineWidth: isSelected ? 2 : 1)
            )
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct ConfirmationStep: View {
    let booking: Booking?
    @EnvironmentObject var router: AppRouter
    
    var body: some View {
        VStack(spacing: Spacing.xl) {
            Spacer()
            
            ZStack {
                Circle()
                    .fill(Color.successLight)
                    .frame(width: 100, height: 100)
                
                Image.system(AppIcon.checkmark, size: 48)
                    .foregroundColor(.success)
            }
            
            VStack(spacing: Spacing.md) {
                Text("Réservation confirmée !")
                    .nTitle2()
                    .foregroundColor(.textPrimary)
                
                Text("Votre paiement a été validé. Le prestataire a été notifié.")
                    .nBody()
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, Spacing.xxl)
                
                if let booking = booking {
                    VStack(spacing: Spacing.sm) {
                        Text("Numéro de réservation")
                            .nCaption1()
                            .foregroundColor(.textTertiary)
                        Text(booking.bookingNumber)
                            .nTitle3()
                            .fontWeight(.bold)
                            .foregroundColor(.textPrimary)
                        
                        Text(booking.scheduledStartAt.bookingDateTimeDisplay)
                            .nSubheadline()
                            .foregroundColor(.textSecondary)
                    }
                    .padding(Spacing.lg)
                    .background(Color.surface)
                    .cornerRadius(CornerRadius.md)
                }
            }
            
            Spacer()
            
            VStack(spacing: Spacing.md) {
                Button("Voir mes réservations") {
                    router.dismissFullScreen()
                    router.switchToTab(.bookings)
                }
                .primaryButton()
                
                Button("Retour à l'accueil") {
                    router.dismissFullScreen()
                    router.switchToTab(.home)
                }
                .tertiaryButton()
            }
            .padding(.bottom, Spacing.huge)
        }
    }
}