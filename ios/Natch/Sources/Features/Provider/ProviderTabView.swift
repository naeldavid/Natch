import SwiftUI

struct ProviderTabView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var providerService = ServiceContainer.shared.providerService
    
    var body: some View {
        TabView(selection: $router.selectedTab) {
            // Dashboard
            NavigationStack(path: $router.providerPath) {
                ProviderDashboardView()
                    .navigationDestination(for: AppRouter.ProviderDestination.self) { destination in
                        providerDestination(destination)
                    }
            }
            .tabItem {
                Label("Tableau de bord", systemImage: AppIcon.dashboard)
            }
            .tag(AppRouter.Tab.dashboard)
            
            // Services
            NavigationStack(path: $router.providerPath) {
                ProviderServicesView()
                    .navigationDestination(for: AppRouter.ProviderDestination.self) { destination in
                        providerDestination(destination)
                    }
            }
            .tabItem {
                Label("Services", systemImage: AppIcon.services)
            }
            .tag(AppRouter.Tab.services)
            
            // Calendar
            NavigationStack(path: $router.providerPath) {
                ProviderCalendarView()
                    .navigationDestination(for: AppRouter.ProviderDestination.self) { destination in
                        providerDestination(destination)
                    }
            }
            .tabItem {
                Label("Calendrier", systemImage: AppIcon.calendar)
            }
            .tag(AppRouter.Tab.calendar)
            
            // Earnings
            NavigationStack(path: $router.providerPath) {
                ProviderEarningsView()
                    .navigationDestination(for: AppRouter.ProviderDestination.self) { destination in
                        providerDestination(destination)
                    }
            }
            .tabItem {
                Label("Revenus", systemImage: AppIcon.earnings)
            }
            .tag(AppRouter.Tab.earnings)
            
            // Profile
            NavigationStack(path: $router.providerPath) {
                ProviderProfileView()
                    .navigationDestination(for: AppRouter.ProviderDestination.self) { destination in
                        providerDestination(destination)
                    }
            }
            .tabItem {
                Label("Profil", systemImage: AppIcon.profile)
            }
            .tag(AppRouter.Tab.profile)
        }
        .accentColor(.primary)
        .onAppear {
            Task {
                await providerService.loadProfile()
                await providerService.loadDashboard()
            }
        }
    }
    
    @ViewBuilder
    private func providerDestination(_ destination: AppRouter.ProviderDestination) -> some View {
        switch destination {
        case .serviceDetail(let serviceId):
            ServiceDetailView(serviceId: serviceId)
        case .createService:
            ServiceCreationView()
        case .editService(let serviceId):
            ServiceEditView(serviceId: serviceId)
        case .availability:
            ProviderAvailabilityView()
        case .addWeeklyAvailability:
            AddWeeklyAvailabilityView()
        case .editWeeklyAvailability(let id):
            EditWeeklyAvailabilityView(availabilityId: id)
        case .addUnavailableDates:
            AddUnavailableDatesView()
        case .bookingDetail(let bookingId):
            BookingDetailView(bookingId: bookingId)
        case .earnings:
            ProviderEarningsView()
        case .payouts:
            ProviderPayoutsView()
        case .payoutDetail(let payoutId):
            PayoutDetailView(payoutId: payoutId)
        case .verification:
            ProviderVerificationView()
        case .paymentAccount:
            PaymentAccountView()
        case .messages:
            MessagesView()
        case .conversation(let conversationId):
            ConversationView(conversationId: conversationId)
        case .reviews:
            ProviderReviewsView()
        case .profile:
            ProviderProfileView()
        case .settings:
            ProviderSettingsView()
        }
    }
}

// MARK: - Provider Views

struct ProviderDashboardView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var providerService = ServiceContainer.shared.providerService
    @State private var isLoading = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                ScrollView {
                    LazyVStack(spacing: Spacing.xl, pinnedViews: [.sectionHeaders]) {
                        // Today's Bookings
                        SectionHeader("Aujourd'hui") {
                            router.providerPath.append(AppRouter.ProviderDestination.bookingDetail(""))
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                        
                        if providerService.dashboard?.todayBookings.isEmpty ?? true {
                            EmptyState(
                                icon: AppIcon.calendar,
                                title: "Aucune réservation aujourd'hui",
                                message: "Profitez de votre journée !"
                            )
                            .padding(.horizontal, Spacing.screenPadding)
                        } else {
                            ForEach(providerService.dashboard?.todayBookings ?? []) { booking in
                                BookingCard(booking: booking.toListItem()) { action in
                                    handleBookingAction(booking, action: action)
                                }
                                .padding(.horizontal, Spacing.screenPadding)
                            }
                        }
                        
                        // Pending Bookings
                        SectionHeader("En attente") {
                            router.providerPath.append(AppRouter.ProviderDestination.bookingDetail(""))
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                        
                        if providerService.dashboard?.pendingBookings.isEmpty ?? true {
                            EmptyState(
                                icon: AppIcon.clock,
                                title: "Aucune demande en attente",
                                message: "Les nouvelles demandes apparaîtront ici"
                            )
                            .padding(.horizontal, Spacing.screenPadding)
                        } else {
                            ForEach(providerService.dashboard?.pendingBookings ?? []) { booking in
                                BookingCard(booking: booking.toListItem()) { action in
                                    handleBookingAction(booking, action: action)
                                }
                                .padding(.horizontal, Spacing.screenPadding)
                            }
                        }
                        
                        // Earnings Summary
                        if let earnings = providerService.dashboard?.earnings {
                            SectionHeader("Revenus") {
                                router.providerPath.append(AppRouter.ProviderDestination.earnings)
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            
                            EarningsSummaryCard(earnings: earnings)
                                .padding(.horizontal, Spacing.screenPadding)
                        }
                        
                        // Quick Actions
                        SectionHeader("Actions rapides") { }
                            .padding(.horizontal, Spacing.screenPadding)
                        
                        QuickActionsGrid()
                            .padding(.horizontal, Spacing.screenPadding)
                        
                        Spacer(minLength: Spacing.huge)
                    }
                }
                .refreshable {
                    await providerService.loadDashboard()
                }
            }
            .navigationTitle("Tableau de bord")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { router.providerPath.append(AppRouter.ProviderDestination.messages) }) {
                        ZStack {
                            Image.system(AppIcon.messages, size: IconSize.md)
                            if container.messagingService.unreadCount > 0 {
                                Circle()
                                    .fill(Color.error)
                                    .frame(width: 16, height: 16)
                                    .overlay(
                                        Text("\(container.messagingService.unreadCount)")
                                            .font(.system(size: 10, weight: .bold))
                                            .foregroundColor(.white)
                                    )
                                    .offset(x: 8, y: -8)
                            }
                        }
                    }
                }
                
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { router.providerPath.append(AppRouter.ProviderDestination.settings) }) {
                        Image.system(AppIcon.settings, size: IconSize.md)
                    }
                }
            }
        }
        .task {
            await providerService.loadDashboard()
        }
    }
    
    private func handleBookingAction(_ booking: BookingSummary, action: AppRouter.BookingAction) {
        // Handle actions
    }
}

struct EarningsSummaryCard: View {
    let earnings: ProviderEarnings
    
    var body: some View {
        VStack(spacing: Spacing.md) {
            HStack(spacing: Spacing.lg) {
                EarningsMetric(
                    title: "Disponible",
                    amount: earnings.formattedAvailableBalance,
                    color: .success,
                    icon: AppIcon.moneyFill
                )
                
                EarningsMetric(
                    title: "Ce mois",
                    amount: earnings.formattedThisMonth,
                    color: .primary,
                    icon: AppIcon.calendar
                )
                
                EarningsMetric(
                    title: "En attente",
                    amount: earnings.formattedPendingPayouts,
                    color: .warning,
                    icon: AppIcon.clock
                )
            }
            
            Divider()
            
            HStack {
                Text("Total cumulé")
                    .nSubheadline()
                    .foregroundColor(.textSecondary)
                
                Spacer()
                
                Text(earnings.formattedTotalEarnings)
                    .nTitle3()
                    .fontWeight(.bold)
                    .foregroundColor(.textPrimary)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .cornerRadius(CornerRadius.md)
    }
}

struct EarningsMetric: View {
    let title: String
    let amount: String
    let color: Color
    let icon: String
    
    var body: some View {
        VStack(spacing: Spacing.xs) {
            Image.system(icon, size: IconSize.lg)
                .foregroundColor(color)
            
            Text(amount)
                .nTitle3()
                .fontWeight(.bold)
                .foregroundColor(.textPrimary)
            
            Text(title)
                .nCaption1()
                .foregroundColor(.textTertiary)
        }
        .frame(maxWidth: .infinity)
    }
}

struct QuickActionsGrid: View {
    @EnvironmentObject var router: AppRouter
    
    private let actions: [(String, String, AppRouter.ProviderDestination)] = [
        ("Nouveau service", AppIcon.plus, .createService),
        ("Disponibilités", AppIcon.calendarBadgePlus, .availability),
        ("Revenus", AppIcon.moneyFill, .earnings),
        ("Profil", AppIcon.profile, .profile),
    ]
    
    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.md) {
            ForEach(actions, id: \.1) { title, icon, destination in
                Button(action: { router.providerPath.append(destination) }) {
                    VStack(spacing: Spacing.sm) {
                        ZStack {
                            Circle()
                                .fill(Color.primaryLight)
                                .frame(width: 56, height: 56)
                            
                            Image.system(icon, size: IconSize.lg)
                                .foregroundColor(.primary)
                        }
                        
                        Text(title)
                            .nSubheadline()
                            .fontWeight(.medium)
                            .foregroundColor(.textPrimary)
                            .multilineTextAlignment(.center)
                            .lineLimit(2)
                    }
                    .padding(.vertical, Spacing.md)
                    .frame(maxWidth: .infinity)
                    .background(Color.surface)
                    .cornerRadius(CornerRadius.md)
                    .elevation1()
                }
            }
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct ProviderServicesView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var providerService = ServiceContainer.shared.providerService
    @State private var isLoading = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if providerService.services.isEmpty && !isLoading {
                    EmptyState(
                        illustration: .services,
                        title: "Aucun service",
                        message: "Créez votre premier service pour commencer à recevoir des réservations",
                        actionTitle: "Créer un service",
                        action: { router.providerPath.append(AppRouter.ProviderDestination.createService) }
                    )
                } else {
                    List {
                        ForEach(providerService.services) { service in
                            ProviderServiceRow(service: service)
                                .listRowSeparator(.hidden)
                                .listRowInsets(EdgeInsets(
                                    top: Spacing.sm,
                                    leading: Spacing.screenPadding,
                                    bottom: Spacing.sm,
                                    trailing: Spacing.screenPadding
                                ))
                                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                    Button {
                                        router.providerPath.append(AppRouter.ProviderDestination.editService(service.id))
                                    } label: {
                                        Label("Modifier", systemImage: AppIcon.edit)
                                    }
                                    .tint(.primary)
                                    
                                    Button(role: .destructive) {
                                        Task {
                                            try? await providerService.deleteService(service.id)
                                        }
                                    } label: {
                                        Label("Supprimer", systemImage: AppIcon.delete)
                                    }
                                }
                        }
                        .listStyle(.plain)
                        .background(Color.background)
                    }
                }
                .refreshable {
                    await providerService.loadServices()
                }
            }
            .navigationTitle("Mes services")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: { router.providerPath.append(AppRouter.ProviderDestination.createService) }) {
                        Image.system(AppIcon.plus, size: IconSize.md)
                    }
                }
            }
        }
        .task {
            await providerService.loadServices()
        }
    }
}

struct ProviderServiceRow: View {
    let service: Service
    
    var body: some View {
        HStack(spacing: Spacing.md) {
            AsyncImage(url: service.primaryImageURL) { phase in
                if case .success(let image) = phase {
                    image
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                } else {
                    Rectangle().fill(Color.border)
                }
            }
            .frame(width: 64, height: 64)
            .aspectRatio(1, contentMode: .fill)
            .clipped()
            .cornerRadius(CornerRadius.md)
            
            VStack(alignment: .leading, spacing: Spacing.xs) {
                Text(service.titleFr)
                    .nSubheadline()
                    .fontWeight(.medium)
                    .foregroundColor(.textPrimary)
                    .lineLimit(1)
                
                Text(service.category?.nameFr ?? "")
                    .nCaption1()
                    .foregroundColor(.textTertiary)
                
                HStack(spacing: Spacing.sm) {
                    StatusBadge(status: service.isActive ? .active : .inactive)
                    Text(service.formattedBasePrice)
                        .nCaption1()
                        .fontWeight(.semibold)
                        .foregroundColor(.primary)
                }
            }
            
            Spacer()
            
            Image.system(AppIcon.chevronRight, size: IconSize.sm)
                .foregroundColor(.textTertiary)
        }
        .padding(.vertical, Spacing.sm)
    }
}

enum StatusBadge: View {
    case active, inactive
    
    var body: some View {
        switch self {
        case .active:
            Text("Actif")
                .nCaption2()
                .fontWeight(.semibold)
                .foregroundColor(.success)
                .padding(.horizontal, Spacing.sm)
                .padding(.vertical, Spacing.xs)
                .background(Color.successLight)
                .cornerRadius(CornerRadius.full)
        case .inactive:
            Text("Inactif")
                .nCaption2()
                .fontWeight(.semibold)
                .foregroundColor(.textTertiary)
                .padding(.horizontal, Spacing.sm)
                .padding(.vertical, Spacing.xs)
                .background(Color.surfaceHover)
                .cornerRadius(CornerRadius.full)
        }
    }
}

struct ProviderCalendarView: View {
    var body: some View {
        NavigationStack {
            Text("Calendrier des disponibilités")
                .navigationTitle("Calendrier")
        }
    }
}

struct ProviderEarningsView: View {
    @EnvironmentObject var container: ServiceContainer
    @StateObject private var providerService = ServiceContainer.shared.providerService
    
    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(spacing: Spacing.xl) {
                    if let earnings = providerService.earnings {
                        EarningsSummaryCard(earnings: earnings)
                            .padding(.horizontal, Spacing.screenPadding)
                    }
                    
                    // Payouts
                    SectionHeader("Derniers virements") {
                        router.providerPath.append(AppRouter.ProviderDestination.payouts)
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                    
                    if providerService.payouts.isEmpty {
                        EmptyState(
                            icon: AppIcon.money,
                            title: "Aucun virement",
                            message: "Vos virements apparaîtront ici"
                        )
                        .padding(.horizontal, Spacing.screenPadding)
                    } else {
                        ForEach(providerService.payouts) { payout in
                            PayoutRow(payout: payout)
                                .padding(.horizontal, Spacing.screenPadding)
                        }
                    }
                }
            }
            .navigationTitle("Revenus")
            .navigationBarTitleDisplayMode(.large)
        }
        .task {
            await providerService.loadEarnings()
            await providerService.loadPayouts()
        }
    }
}

struct PayoutRow: View {
    let payout: Payout
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            HStack {
                VStack(alignment: .leading) {
                    Text(payout.formattedAmount)
                        .nSubheadline()
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                    
                    Text(payout.initiatedAt.formatted(.dateTime.day().month().year().locale(Locale(identifier: "fr_FR"))))
                        .nCaption1()
                        .foregroundColor(.textTertiary)
                }
                
                Spacer()
                
                StatusBadge(status: payout.status)
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .cornerRadius(CornerRadius.md)
    }
}

struct ProviderProfileView: View {
    @EnvironmentObject var container: ServiceContainer
    @StateObject private var providerService = ServiceContainer.shared.providerService
    @State private var showingEdit = false
    
    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(spacing: Spacing.xl) {
                    // Profile Header
                    if let profile = providerService.profile {
                        VStack(spacing: Spacing.md) {
                            AsyncImage(url: profile.user?.profile?.avatarURL) { phase in
                                if case .success(let image) = phase {
                                    image
                                        .resizable()
                                        .aspectRatio(contentMode: .fill)
                                } else {
                                    Circle().fill(Color.border)
                                }
                            }
                            .frame(width: 100, height: 100)
                            .clipShape(Circle())
                            .overlay {
                                if profile.isVerified {
                                    Image.system(AppIcon.verified, size: IconSize.xl)
                                        .foregroundColor(.success)
                                        .background(Circle().fill(Color.surface).frame(width: 36, height: 36))
                                        .offset(x: 30, y: 30)
                                }
                            }
                        
                        Text(profile.businessName ?? "Nom d'entreprise")
                            .nTitle2()
                            .foregroundColor(.textPrimary)
                        
                        if let description = profile.description {
                            Text(description)
                                .nBody()
                                .foregroundColor(.textSecondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, Spacing.xxl)
                        }
                        
                        // Stats
                        HStack(spacing: Spacing.lg) {
                            StatItem(
                                value: String(format: "%.1f", profile.averageRating),
                                label: "Note",
                                icon: AppIcon.starFill,
                                color: .accent
                            )
                            
                            StatItem(
                                value: "\(profile.totalReviews)",
                                label: "Avis",
                                icon: AppIcon.message,
                                color: .primary
                            )
                            
                            StatItem(
                                value: "\(profile.totalCompletedBookings)",
                                label: "Prestations",
                                icon: AppIcon.checkmark,
                                color: .success
                            )
                        }
                    }
                    .padding(.horizontal, Spacing.screenPadding)
                }
                
                // Verification Status
                if let profile = providerService.profile {
                    VerificationStatusCard(profile: profile)
                        .padding(.horizontal, Spacing.screenPadding)
                }
                
                // Menu
                ProfileSection(title: "Mon compte") {
                    ProfileMenuItem(
                        icon: AppIcon.profile,
                        title: "Modifier le profil",
                        subtitle: "Informations professionnelles",
                        action: { showingEdit = true }
                    )
                    
                    ProfileMenuItem(
                        icon: AppIcon.verified,
                        title: "Vérification",
                        subtitle: providerService.profile?.verificationStatus.displayName ?? "Statut",
                        action: { router.providerPath.append(AppRouter.ProviderDestination.verification) }
                    )
                    
                    ProfileMenuItem(
                        icon: AppIcon.wallet,
                        title: "Compte de paiement",
                        subtitle: providerService.paymentAccount?.payoutsEnabled == true ? "Actif" : "Configuration requise",
                        action: { router.providerPath.append(AppRouter.ProviderDestination.paymentAccount) }
                    )
                }
                
                ProfileSection(title: "Préférences") {
                    ProfileMenuItem(
                        icon: AppIcon.settings,
                        title: "Paramètres",
                        subtitle: "Notifications, confidentialité",
                        action: { router.providerPath.append(AppRouter.ProviderDestination.settings) }
                    )
                }
            }
            .navigationTitle("Profil")
            .navigationBarTitleDisplayMode(.large)
            .sheet(isPresented: $showingEdit) {
                EditProviderProfileView()
            }
        }
    }
}

struct StatItem: View {
    let value: String
    let label: String
    let icon: String
    let color: Color
    
    var body: some View {
        VStack(spacing: Spacing.xs) {
            Image.system(icon, size: IconSize.lg)
                .foregroundColor(color)
            
            Text(value)
                .nTitle3()
                .fontWeight(.bold)
                .foregroundColor(.textPrimary)
            
            Text(label)
                .nCaption1()
                .foregroundColor(.textTertiary)
        }
        .frame(maxWidth: .infinity)
    }
}

struct VerificationStatusCard: View {
    let profile: ProviderProfile
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            HStack {
                Image.system(
                    profile.verificationStatus == .verified ? AppIcon.verified :
                    profile.verificationStatus == .pendingVerification ? AppIcon.pending : AppIcon.cancel,
                    size: IconSize.lg
                )
                .foregroundColor(
                    profile.verificationStatus == .verified ? .success :
                    profile.verificationStatus == .pendingVerification ? .warning : .error
                )
                
                VStack(alignment: .leading) {
                    Text("Statut de vérification")
                        .nSubheadline()
                        .fontWeight(.medium)
                        .foregroundColor(.textPrimary)
                    
                    Text(profile.verificationStatus.displayName)
                        .nCaption1()
                        .foregroundColor(.textSecondary)
                }
                
                Spacer()
                
                if profile.verificationStatus != .verified {
                    Button("Compléter") {
                        // Navigate to verification
                    }
                    .secondaryButton(size: .small)
                }
            }
            
            if profile.verificationStatus == .pendingVerification {
                Text("Vos documents sont en cours de vérification. Cela prend généralement 24-48h.")
                    .nFootnote()
                    .foregroundColor(.textSecondary)
            } else if profile.verificationStatus == .rejected {
                if let reason = profile.verificationRejectionReason {
                    Text("Rejeté : \(reason)")
                        .nFootnote()
                        .foregroundColor(.error)
                }
            }
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .cornerRadius(CornerRadius.md)
    }
}

struct ProviderAvailabilityView: View {
    var body: some View {
        NavigationStack {
            Text("Gestion des disponibilités")
                .navigationTitle("Disponibilités")
        }
    }
}

struct AddWeeklyAvailabilityView: View {
    var body: some View {
        Text("Ajouter disponibilité hebdomadaire")
    }
}

struct EditWeeklyAvailabilityView: View {
    let availabilityId: String
    var body: some View {
        Text("Modifier disponibilité")
    }
}

struct AddUnavailableDatesView: View {
    var body: some View {
        Text("Ajouter dates indisponibles")
    }
}

struct BookingDetailView: View {
    let bookingId: String
    var body: some View {
        Text("Détail réservation")
    }
}

struct ProviderPayoutsView: View {
    var body: some View {
        NavigationStack {
            Text("Historique des virements")
                .navigationTitle("Virements")
        }
    }
}

struct PayoutDetailView: View {
    let payoutId: String
    var body: some View {
        Text("Détail virement")
    }
}

struct ProviderVerificationView: View {
    var body: some View {
        NavigationStack {
            Text("Vérification du compte")
                .navigationTitle("Vérification")
        }
    }
}

struct PaymentAccountView: View {
    var body: some View {
        NavigationStack {
            Text("Compte de paiement")
                .navigationTitle("Paiement")
        }
    }
}

struct ProviderReviewsView: View {
    var body: some View {
        NavigationStack {
            Text("Mes avis")
                .navigationTitle("Avis")
        }
    }
}

struct ProviderSettingsView: View {
    var body: some View {
        NavigationStack {
            Text("Paramètres prestataire")
                .navigationTitle("Paramètres")
        }
    }
}

struct EditProviderProfileView: View {
    var body: some View {
        NavigationStack {
            Text("Modifier le profil")
                .navigationTitle("Modifier")
        }
    }
}

struct ServiceCreationView: View {
    var body: some View {
        NavigationStack {
            Text("Créer un service")
                .navigationTitle("Nouveau service")
        }
    }
}

struct ServiceEditView: View {
    let serviceId: String
    var body: some View {
        NavigationStack {
            Text("Modifier le service")
                .navigationTitle("Modifier")
        }
    }
}

struct ConversationView: View {
    let conversationId: String
    var body: some View {
        NavigationStack {
            Text("Conversation")
                .navigationTitle("Messages")
        }
    }
}