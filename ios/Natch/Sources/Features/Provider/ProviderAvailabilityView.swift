import SwiftUI

@MainActor
final class ProviderAvailabilityViewModel: ObservableObject {
    @Published var weekly: [WeeklyAvailability] = []
    @Published var unavailableDates: [UnavailableDate] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var actingId: String?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = weekly.isEmpty && unavailableDates.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            async let weeklyResult = container.providers.weeklyAvailability()
            async let datesResult = container.providers.unavailableDates()
            weekly = try await weeklyResult
            unavailableDates = try await datesResult
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func addWeekly(day: Int, start: String, end: String) async {
        actingId = "new"
        defer { actingId = nil }
        do {
            let slot = try await container.providers.addWeeklyAvailability(
                WeeklyAvailabilityInput(dayOfWeek: day, startTime: start, endTime: end)
            )
            weekly.append(slot)
            weekly.sort { ($0.dayOfWeek, $0.startTime) < ($1.dayOfWeek, $1.startTime) }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func deleteWeekly(_ slot: WeeklyAvailability) async {
        actingId = slot.id
        defer { actingId = nil }
        do {
            try await container.providers.deleteWeeklyAvailability(slot.id)
            weekly.removeAll { $0.id == slot.id }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func addUnavailableDate(start: String, end: String, reason: String?) async {
        actingId = "new-date"
        defer { actingId = nil }
        do {
            let date = try await container.providers.addUnavailableDate(
                UnavailableDateInput(startDate: start, endDate: end, reason: reason)
            )
            unavailableDates.append(date)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func deleteUnavailableDate(_ date: UnavailableDate) async {
        actingId = date.id
        defer { actingId = nil }
        do {
            try await container.providers.deleteUnavailableDate(date.id)
            unavailableDates.removeAll { $0.id == date.id }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    /// Slots grouped by day for display.
    func weeklyByDay(_ day: Int) -> [WeeklyAvailability] {
        weekly.filter { $0.dayOfWeek == day }
    }
}

struct ProviderAvailabilityView: View {
    @StateObject private var viewModel: ProviderAvailabilityViewModel
    @State private var showAddWeekly = false
    @State private var showAddDate = false
    @State private var addDay = 0

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: ProviderAvailabilityViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading {
                LoadingState()
            } else if let error = viewModel.error, viewModel.weekly.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else {
                content
            }
        }
        .navigationTitle("Disponibilités")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
        .sheet(isPresented: $showAddWeekly) {
            WeeklySlotEditorView(day: addDay) { start, end in
                await viewModel.addWeekly(day: addDay, start: start, end: end)
            }
        }
        .sheet(isPresented: $showAddDate) {
            UnavailableDateEditorView { start, end, reason in
                await viewModel.addUnavailableDate(start: start, end: end, reason: reason)
            }
        }
    }

    private var content: some View {
        List {
            Section {
                ForEach(0..<7, id: \.self) { day in
                    dayRow(day)
                }
            } header: {
                Text("Planning hebdomadaire")
            } footer: {
                Text("Définissez les créneaux où vous acceptez les réservations. Les clients ne peuvent réserver que dans ces créneaux.")
                    .font(.nCaption1)
            }

            Section {
                ForEach(viewModel.unavailableDates) { date in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(date.startDate) → \(date.endDate)")
                                .nSubheadline
                                .foregroundColor(.textPrimary)
                            if let reason = date.reason, !reason.isEmpty {
                                Text(reason)
                                    .nCaption1
                                    .foregroundColor(.textSecondary)
                            }
                        }
                        Spacer()
                        Button(role: .destructive) {
                            Task { await viewModel.deleteUnavailableDate(date) }
                        } label: {
                            Image.nSymbol("trash", size: 16)
                        }
                        .disabled(viewModel.actingId == date.id)
                    }
                }
                Button {
                    showAddDate = true
                } label: {
                    Label("Ajouter une indisponibilité", systemImage: "plus.circle")
                        .foregroundColor(.brand)
                }
            } header: {
                Text("Indisponibilités")
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.background)
    }

    private func dayRow(_ day: Int) -> some View {
        let slots = viewModel.weeklyByDay(day)
        return VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                Text(WeeklyAvailability.dayNamesFr[safe: day] ?? "—")
                    .nSubheadline
                    .fontWeight(.medium)
                    .foregroundColor(.textPrimary)
                Spacer()
                Button {
                    addDay = day
                    showAddWeekly = true
                } label: {
                    Image.nSymbol("plus.circle", size: 18)
                        .foregroundColor(.brand)
                }
                .disabled(viewModel.actingId == "new")
                .accessibilityLabel("Ajouter un créneau")
            }
            if slots.isEmpty {
                Text("Indisponible")
                    .nCaption1
                    .foregroundColor(.textTertiary)
            } else {
                ForEach(slots) { slot in
                    HStack {
                        Text(slot.timeRange)
                            .nFootnote
                            .foregroundColor(.textSecondary)
                        Spacer()
                        Button(role: .destructive) {
                            Task { await viewModel.deleteWeekly(slot) }
                        } label: {
                            Image.nSymbol("trash", size: 14)
                        }
                        .disabled(viewModel.actingId == slot.id)
                        .accessibilityLabel("Supprimer le créneau")
                    }
                }
            }
        }
        .padding(.vertical, 2)
    }
}

extension Collection {
    subscript(safe index: Index) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

// MARK: - Weekly slot editor

struct WeeklySlotEditorView: View {
    @Environment(\.dismiss) private var dismiss
    let day: Int
    let onSave: (String, String) async -> Void

    @State private var startTime = "08:00"
    @State private var endTime = "18:00"
    @State private var isSaving = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Jour") {
                    Text(WeeklyAvailability.dayNamesFr[safe: day] ?? "—")
                        .nBody
                        .foregroundColor(.textPrimary)
                }
                Section {
                    HStack {
                        Text("Début")
                        Spacer()
                        TextField("HH:mm", text: $startTime)
                            .multilineTextAlignment(.trailing)
                            .keyboardType(.numbersAndPunctuation)
                            .frame(width: 90)
                    }
                    HStack {
                        Text("Fin")
                        Spacer()
                        TextField("HH:mm", text: $endTime)
                            .multilineTextAlignment(.trailing)
                            .keyboardType(.numbersAndPunctuation)
                            .frame(width: 90)
                    }
                } header: {
                    Text("Créneau horaire")
                } footer: {
                    Text("Format 24h, ex. 08:00 – 18:00")
                        .font(.nCaption1)
                }
                Section {
                    NatchButton(
                        "Ajouter",
                        isLoading: isSaving,
                        isDisabled: !isValidTimeRange
                    ) {
                        isSaving = true
                        Task {
                            await onSave(normalizedStart, normalizedEnd)
                            isSaving = false
                            dismiss()
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Nouveau créneau")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private var normalizedStart: String { normalize(startTime) }
    private var normalizedEnd: String { normalize(endTime) }

    private func normalize(_ value: String) -> String {
        let parts = value.split(separator: ":")
        guard parts.count == 2, let hour = Int(parts[0]), let minute = Int(parts[1]) else {
            return value
        }
        return String(format: "%02d:%02d", min(hour, 23), min(minute, 59))
    }

    private var isValidTimeRange: Bool {
        let startParts = startTime.split(separator: ":")
        let endParts = endTime.split(separator: ":")
        guard startParts.count == 2, endParts.count == 2,
              let startHour = Int(startParts[0]), let startMinute = Int(startParts[1]),
              let endHour = Int(endParts[0]), let endMinute = Int(endParts[1])
        else { return false }
        return (endHour, endMinute) > (startHour, startMinute)
    }
}

// MARK: - Unavailable date editor

struct UnavailableDateEditorView: View {
    @Environment(\.dismiss) private var dismiss
    let onSave: (String, String, String?) async -> Void

    @State private var startDate = Date()
    @State private var endDate = Date()
    @State private var reason = ""
    @State private var isSaving = false

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    var body: some View {
        NavigationStack {
            Form {
                Section("Période") {
                    DatePicker("Du", selection: $startDate, displayedComponents: .date)
                    DatePicker("Au", selection: $endDate, in: startDate..., displayedComponents: .date)
                }
                Section {
                    NatchTextField(title: "Raison (facultatif)", text: $reason, placeholder: "Congés, formation…")
                }
                Section {
                    NatchButton(
                        "Ajouter",
                        isLoading: isSaving,
                        action: {
                            isSaving = true
                            Task {
                                await onSave(
                                    Self.dayFormatter.string(from: startDate),
                                    Self.dayFormatter.string(from: endDate),
                                    reason.nTrimmed.isEmpty ? nil : reason.nTrimmed
                                )
                                isSaving = false
                                dismiss()
                            }
                        }
                    )
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Indisponibilité")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}