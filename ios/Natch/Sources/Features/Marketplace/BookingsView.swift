import SwiftUI

struct BookingsView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var bookingService = ServiceContainer.shared.bookingService
    @State private var selectedStatus: Booking.BookingStatus? = nil
    @State private var showingFilters = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                VStack(spacing: 0) {
                    // Status filter tabs
                    StatusFilterTabs(selectedStatus: $selectedStatus)
                        .padding(.horizontal, Spacing.screenPadding)
                        .padding(.vertical, Spacing.md)
                        .background(Color.surface)
                    
                    // Bookings list
                    if bookingService.isLoading && bookingService.customerBookings.isEmpty {
                        LoadingState()
                    } else if filteredBookings.isEmpty {
                        EmptyState.noBookings()
                    } else {
                        List {
                            ForEach(filteredBookings) { booking in
                                BookingRowView(
                                    booking: booking.toListItem(),
                                    onTap: {
                                        router.customerPath.append(AppRouter.CustomerDestination.bookingDetail(booking.id))
                                    },
                                    onAction: { action in
                                        handleBookingAction(booking, action: action)
                                    }
                                )
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(
                                    top: Spacing.sm,
                                    leading: Spacing.screenPadding,
                                    bottom: Spacing.sm,
                                    trailing: Spacing.screenPadding
                                ))
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    if booking.status == .pending || booking.status == .confirmed {
                                        Button(role: .destructive) {
                                            handleBookingAction(booking, action: .cancel)
                                        } label: {
                                            Label("Annuler", systemImage: AppIcon.cancel)
                                        }
                                    }
                                    
                                    Button {
                                        handleBookingAction(booking, action: .contact)
                                    } label: {
                                        Label("Contacter", systemImage: AppIcon.message)
                                    }
                                    .tint(.primary)
                                }
                            }
                        }
                        .listStyle(.plain)
                        .background(Color.background)
                    }
                }
                .refreshable {
                    await bookingService.loadCustomerBookings(status: selectedStatus?.rawValue)
                }
            }
            .navigationTitle("Mes réservations")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { showingFilters = true }) {
                        Image.system(AppIcon.filter, size: IconSize.md)
                    }
                }
            }
            .sheet(isPresented: $showingFilters) {
                BookingFiltersSheet(selectedStatus: $selectedStatus)
            }
        }
        .task {
            await bookingService.loadCustomerBookings(status: selectedStatus?.rawValue)
        }
    }
    
    private var filteredBookings: [Booking] {
        bookingService.customerBookings
    }
    
    private func handleBookingAction(_ booking: Booking, action: AppRouter.BookingAction) {
        Task {
            do {
                switch action {
                case .cancel:
                    let reason = "Annulé par l'utilisateur" // Would show action sheet
                    _ = try await bookingService.cancelBooking(booking.id, reason: reason)
                case .reschedule:
                    // Show date picker
                    break
                case .contact:
                    router.customerPath.append(AppRouter.CustomerDestination.conversation(booking.conversationId ?? ""))
                case .complete:
                    _ = try await bookingService.completeBooking(booking.id)
                case .review:
                    // Show review sheet
                    break
                }
            } catch {
                // Handle error
            }
        }
    }
}

struct StatusFilterTabs: View {
    @Binding var selectedStatus: Booking.BookingStatus?
    
    private let statuses: [(Booking.BookingStatus?, String)] = [
        (nil, "Toutes"),
        (.pending, "En attente"),
        (.confirmed, "Confirmées"),
        (.inProgress, "En cours"),
        (.completed, "Terminées"),
        (.cancelledByCustomer, "Annulées"),
    ]
    
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: Spacing.sm) {
                ForEach(statuses, id: \.0) { status, label in
                    Button(action: { selectedStatus = status }) {
                        Text(label)
                            .nSubheadline()
                            .fontWeight(.medium)
                            .foregroundColor(selectedStatus == status ? .textInverse : .textPrimary)
                            .padding(.horizontal, Spacing.md)
                            .padding(.vertical, Spacing.sm)
                            .background(selectedStatus == status ? Color.primary : Color.surfaceHover)
                            .cornerRadius(CornerRadius.full)
                    }
                    .buttonStyle(PlainButtonStyle())
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct BookingRowView: View {
    let booking: BookingListItem
    let onTap: () -> Void
    let onAction: (AppRouter.BookingAction) -> Void
    
    var body: some View {
        Button(action: onTap) {
            BookingCard(booking: booking) { action in
                onAction(action)
            }
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct BookingFiltersSheet: View {
    @Binding var selectedStatus: Booking.BookingStatus?
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            List {
                Section("Statut") {
                    ForEach([
                        (nil as Booking.BookingStatus?, "Toutes"),
                        (.pending, "En attente"),
                        (.confirmed, "Confirmées"),
                        (.inProgress, "En cours"),
                        (.completed, "Terminées"),
                        (.cancelledByCustomer, "Annulées"),
                    ], id: \.0) { status, label in
                        Button(action: {
                            selectedStatus = status
                            dismiss()
                        }) {
                            HStack {
                                Text(label)
                                    .foregroundColor(.textPrimary)
                                Spacer()
                                if selectedStatus == status {
                                    Image.system(AppIcon.checkmark, size: IconSize.sm)
                                        .foregroundColor(.primary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Filtrer")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }
}