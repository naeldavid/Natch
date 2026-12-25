import SwiftUI

struct ProfileView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var authService = ServiceContainer.shared.authService
    @StateObject private var profileService = ServiceContainer.shared.profileService
    @State private var showingEditProfile = false
    @State private var showingAddresses = false
    @State private var showingNotifications = false
    @State private var showingSettings = false
    @State private var showingLogoutAlert = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                ScrollView {
                    LazyVStack(spacing: Spacing.xl) {
                        // Profile Header
                        ProfileHeaderView()
                        
                        // Quick Actions
                        QuickActionsGrid()
                        
                        // Menu Sections
                        ProfileSection(title: "Mon compte") {
                            ProfileMenuItem(
                                icon: AppIcon.profile,
                                title: "Mon profil",
                                subtitle: "Informations personnelles",
                                action: { showingEditProfile = true }
                            )
                            
                            ProfileMenuItem(
                                icon: AppIcon.location,
                                title: "Mes adresses",
                                subtitle: "\(profileService.addresses.count) adresse(s) enregistrée(s)",
                                action: { showingAddresses = true }
                            )
                            
                            ProfileMenuItem(
                                icon: AppIcon.notifications,
                                title: "Notifications",
                                subtitle: "Préférences de notification",
                                action: { showingNotifications = true }
                            )
                        }
                        
                        ProfileSection(title: "Mes favoris") {
                            ProfileMenuItem(
                                icon: AppIcon.favorite,
                                title: "Services favoris",
                                subtitle: "Vos services sauvegardés",
                                action: { router.customerPath.append(AppRouter.CustomerDestination.favorites) }
                            )
                            
                            ProfileMenuItem(
                                icon: AppIcon.starFill,
                                title: "Prestataires favoris",
                                subtitle: "Vos prestataires préférés",
                                action: { router.customerPath.append(AppRouter.CustomerDestination.favorites) }
                            )
                            
                            ProfileMenuItem(
                                icon: AppIcon.clock,
                                title: "Récemment vus",
                                subtitle: "Historique de navigation",
                                action: { router.customerPath.append(AppRouter.CustomerDestination.recentlyViewed) }
                            )
                        }
                        
                        ProfileSection(title: "Support") {
                            ProfileMenuItem(
                                icon: AppIcon.help,
                                title: "Aide & Support",
                                subtitle: "FAQ, contact, signalements",
                                action: { router.customerPath.append(AppRouter.CustomerDestination.support) }
                            )
                            
                            ProfileMenuItem(
                                icon: AppIcon.settings,
                                title: "Paramètres",
                                subtitle: "Confidentialité, sécurité, langue",
                                action: { showingSettings = true }
                            )
                        }
                        
                        // Logout
                        Button(role: .destructive) {
                            showingLogoutAlert = true
                        } label: {
                            HStack {
                                Image.system(AppIcon.logout, size: IconSize.md)
                                Text("Se déconnecter")
                                    .nBody()
                                    .foregroundColor(.error)
                                Spacer()
                            }
                            .padding(.vertical, Spacing.md)
                        }
                        .padding(.horizontal, Spacing.screenPadding)
                    }
                    .padding(.bottom, Spacing.huge)
                }
            }
            .navigationTitle("Profil")
            .navigationBarTitleDisplayMode(.large)
            .sheet(isPresented: $showingEditProfile) {
                EditProfileView()
            }
            .sheet(isPresented: $showingAddresses) {
                AddressesView()
            }
            .sheet(isPresented: $showingNotifications) {
                NotificationSettingsView()
            }
            .sheet(isPresented: $showingSettings) {
                SettingsView()
            }
            .alert("Se déconnecter ?", isPresented: $showingLogoutAlert) {
                Button("Annuler", role: .cancel) {}
                Button("Se déconnecter", role: .destructive) {
                    Task {
                        await container.authService.signOut()
                    }
                }
            } message: {
                Text("Êtes-vous sûr de vouloir vous déconnecter ?")
            }
        }
    }
}

struct ProfileHeaderView: View {
    @EnvironmentObject var authService: AuthService
    
    var body: some View {
        VStack(spacing: Spacing.md) {
            // Avatar
            ZStack(alignment: .bottomTrailing) {
                AsyncImage(url: authService.currentUser?.profile?.avatarURL) { phase in
                    if case .success(let image) = phase {
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } else {
                        Circle()
                            .fill(Color.border)
                            .overlay {
                                Image.system(AppIcon.profile, size: 48)
                                    .foregroundColor(.textTertiary)
                            }
                    }
                }
                .frame(width: 100, height: 100)
                .clipShape(Circle())
                
                // Edit button
                Button(action: {}) {
                    Image.system(AppIcon.edit, size: IconSize.sm)
                        .foregroundColor(.textInverse)
                        .frame(width: 32, height: 32)
                        .background(Color.primary)
                        .clipShape(Circle())
                }
                .offset(x: 8, y: 8)
            }
            
            // Name
            Text(authService.currentUser?.profile?.fullName ?? "Utilisateur")
                .nTitle2()
                .foregroundColor(.textPrimary)
            
            // Email & Role
            VStack(spacing: Spacing.xs) {
                Text(authService.currentUser?.email ?? "")
                    .nSubheadline()
                    .foregroundColor(.textSecondary)
                
                HStack(spacing: Spacing.sm) {
                    Text(authService.currentUser?.role.displayName ?? "")
                        .nCaption1()
                        .fontWeight(.medium)
                        .foregroundColor(.primary)
                        .padding(.horizontal, Spacing.sm)
                        .padding(.vertical, Spacing.xs)
                        .background(Color.primaryLight)
                        .cornerRadius(CornerRadius.full)
                    
                    if authService.currentUser?.emailVerified != true {
                        Label("Email non vérifié", systemImage: "envelope.badge")
                            .nCaption1()
                            .foregroundColor(.warning)
                    }
                }
            }
        }
        .padding(.vertical, Spacing.lg)
    }
}

struct QuickActionsGrid: View {
    @EnvironmentObject var router: AppRouter
    @EnvironmentObject var bookingService: BookingService
    @EnvironmentObject var marketplaceService: MarketplaceService
    
    private let actions: [(String, String, AppRouter.Tab, Int?)] = [
        ("Nouvelle réservation", AppIcon.calendarBadgePlus, .explore, nil),
        ("Mes réservations", AppIcon.bookings, .bookings, nil),
        ("Messages", AppIcon.messages, .messages, nil),
        ("Explorer", AppIcon.explore, .explore, nil),
    ]
    
    var body: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: Spacing.md) {
            ForEach(actions, id: \.1) { title, icon, tab, badge in
                Button(action: { router.switchToTab(tab) }) {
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

struct ProfileSection<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.md) {
            Text(title)
                .nFootnote()
                .foregroundColor(.textTertiary)
                .textCase(.uppercase)
                .padding(.horizontal, Spacing.screenPadding)
            
            VStack(spacing: 0) {
                content
            }
            .background(Color.surface)
            .cornerRadius(CornerRadius.md)
            .padding(.horizontal, Spacing.screenPadding)
        }
    }
}

struct ProfileMenuItem: View {
    let icon: String
    let title: String
    let subtitle: String
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            HStack(spacing: Spacing.md) {
                Image.system(icon, size: IconSize.md)
                    .foregroundColor(.primary)
                    .frame(width: 28)
                
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text(title)
                        .nSubheadline()
                        .foregroundColor(.textPrimary)
                    
                    Text(subtitle)
                        .nCaption1()
                        .foregroundColor(.textTertiary)
                }
                
                Spacer()
                
                Image.system(AppIcon.chevronRight, size: IconSize.sm)
                    .foregroundColor(.textTertiary)
            }
            .padding(.vertical, Spacing.md)
            .padding(.horizontal, Spacing.screenPadding)
            .background(Color.surface)
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct EditProfileView: View {
    @EnvironmentObject var authService: AuthService
    @Environment(\.dismiss) private var dismiss
    @State private var firstName = ""
    @State private var lastName = ""
    @State private var phone = ""
    @State private var isLoading = false
    @State private var errorMessage: String?
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Informations personnelles") {
                    TextField("Prénom", text: $firstName)
                    TextField("Nom", text: $lastName)
                    TextField("Téléphone", text: $phone)
                        .keyboardType(.phonePad)
                }
                
                Section("Email") {
                    Text(authService.currentUser?.email ?? "")
                        .foregroundColor(.textSecondary)
                }
            }
            .navigationTitle("Modifier le profil")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Enregistrer") {
                        Task {
                            isLoading = true
                            do {
                                try await authService.updateProfile(ProfileUpdateRequest(
                                    firstName: firstName.isEmpty ? nil : firstName,
                                    lastName: lastName.isEmpty ? nil : lastName,
                                    avatarUrl: nil,
                                    dateOfBirth: nil,
                                    gender: nil,
                                    notificationPreferences: nil
                                ))
                                dismiss()
                            } catch {
                                errorMessage = error.localizedDescription
                            }
                            isLoading = false
                        }
                    }
                    .disabled(isLoading)
            }
        }
    }
}

struct AddressesView: View {
    @EnvironmentObject var profileService: ProfileService
    @Environment(\.dismiss) private var dismiss
    @State private var showingAddAddress = false
    
    var body: some View {
        NavigationStack {
            List {
                ForEach(profileService.addresses) { address in
                    AddressCard(
                        address: address,
                        isSelected: false,
                        onTap: {},
                        onSetDefault: {
                            Task {
                                try? await profileService.setDefaultAddress(address.id)
                            }
                        }
                    )
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(
                        top: Spacing.sm,
                        leading: Spacing.screenPadding,
                        bottom: Spacing.sm,
                        trailing: Spacing.screenPadding
                    ))
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) {
                            Task {
                                try? await profileService.deleteAddress(address.id)
                            }
                        } label: {
                            Label("Supprimer", systemImage: AppIcon.delete)
                        }
                    }
                }
                
                if profileService.addresses.isEmpty {
                    ContentUnavailableView(
                        "Aucune adresse",
                        systemImage: AppIcon.location,
                        description: Text("Ajoutez votre première adresse")
                    )
                }
            }
            .navigationTitle("Mes adresses")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
                
                ToolbarItem(placement: .primaryAction) {
                    Button(action: { showingAddAddress = true }) {
                        Image.system(AppIcon.plus, size: IconSize.md)
                    }
                }
            }
            .sheet(isPresented: $showingAddAddress) {
                AddAddressView()
            }
        }
    }
}

struct AddAddressView: View {
    @EnvironmentObject var profileService: ProfileService
    @Environment(\.dismiss) private var dismiss
    var onSave: ((Address) -> Void)? = nil
    
    @State private var label = "home"
    @State private var recipientName = ""
    @State private var phone = ""
    @State private var addressLine1 = ""
    @State private var addressLine2 = ""
    @State private var city = ""
    @State private var region = ""
    @State private var postalCode = ""
    @State private var isDefault = false
    @State private var isLoading = false
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Type d'adresse") {
                    Picker("Label", selection: $label) {
                        Text("Domicile").tag("home")
                        Text("Travail").tag("work")
                        Text("Autre").tag("other")
                    }
                }
                
                Section("Destinataire") {
                    TextField("Nom du destinataire", text: $recipientName)
                    TextField("Téléphone", text: $phone)
                        .keyboardType(.phonePad)
                }
                
                Section("Adresse") {
                    TextField("Ligne 1 (rue, numéro)", text: $addressLine1)
                    TextField("Ligne 2 (bâtiment, étage)", text: $addressLine2)
                    TextField("Ville", text: $city)
                    TextField("Région", text: $region)
                    TextField("Code postal", text: $postalCode)
                }
                
                Section {
                    Toggle("Adresse par défaut", isOn: $isDefault)
                }
            }
            .navigationTitle("Nouvelle adresse")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Enregistrer") {
                        Task {
                            isLoading = true
                            do {
                                let request = CreateAddressRequest(
                                    label: label,
                                    recipientName: recipientName.isEmpty ? nil : recipientName,
                                    phone: phone.isEmpty ? nil : phone,
                                    addressLine1: addressLine1,
                                    addressLine2: addressLine2.isEmpty ? nil : addressLine2,
                                    city: city,
                                    region: region.isEmpty ? nil : region,
                                    postalCode: postalCode.isEmpty ? nil : postalCode,
                                    country: "SN",
                                    latitude: nil,
                                    longitude: nil,
                                    isDefault: isDefault
                                )
                                
                                let address = try await profileService.createAddress(request)
                                onSave?(address)
                                dismiss()
                            } catch {
                                // Handle error
                            }
                            isLoading = false
                        }
                    }
                    .disabled(isLoading || addressLine1.isEmpty || city.isEmpty)
                }
            }
        }
    }
}

struct EditAddressView: View {
    let addressId: String
    @EnvironmentObject var profileService: ProfileService
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        Text("Éditer l'adresse")
    }
}

struct NotificationSettingsView: View {
    @EnvironmentObject var authService: AuthService
    @Environment(\.dismiss) private var dismiss
    @State private var preferences: User.NotificationPreferences
    
    init() {
        _preferences = State(initialValue: authService.currentUser?.profile?.notificationPreferences ?? User.NotificationPreferences())
    }
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Notifications Push") {
                    Toggle("Activer les notifications push", isOn: $preferences.push)
                    Toggle("Mises à jour de réservation", isOn: $preferences.bookingUpdates)
                    Toggle("Nouveaux messages", isOn: $preferences.messages)
                    Toggle("Promotions", isOn: $preferences.promotions)
                    Toggle("Paiements et virements", isOn: $preferences.payouts)
                }
                
                Section("Email") {
                    Toggle("Notifications par email", isOn: $preferences.email)
                }
                
                Section("SMS") {
                    Toggle("Notifications par SMS", isOn: $preferences.sms)
                }
            }
            .navigationTitle("Notifications")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Enregistrer") {
                        Task {
                            try? await authService.updateProfile(ProfileUpdateRequest(
                                notificationPreferences: preferences
                            ))
                            dismiss()
                        }
                    }
                }
            }
        }
    }
}

struct SettingsView: View {
    @EnvironmentObject var authService: AuthService
    @Environment(\.dismiss) private var dismiss
    @State private var showingDeleteAccount = false
    
    var body: some View {
        NavigationStack {
            List {
                Section("Apparence") {
                    NavigationLink("Thème") {
                        ThemeSettingsView()
                    }
                    NavigationLink("Langue") {
                        LanguageSettingsView()
                    }
                }
                
                Section("Confidentialité & Sécurité") {
                    NavigationLink("Changer le mot de passe") {
                        ChangePasswordView()
                    }
                    NavigationLink("Gérer les sessions") {
                        SessionsView()
                    }
                    NavigationLink("Données personnelles") {
                        PersonalDataView()
                    }
                }
                
                Section("Application") {
                    NavigationLink("À propos") {
                        AboutView()
                    }
                    NavigationLink("Conditions d'utilisation") {
                        TermsView()
                    }
                    NavigationLink("Politique de confidentialité") {
                        PrivacyView()
                    }
                }
                
                Section {
                    Button(role: .destructive) {
                        showingDeleteAccount = true
                    } label: {
                        HStack {
                            Image.system(AppIcon.delete, size: IconSize.md)
                            Text("Supprimer mon compte")
                                .foregroundColor(.error)
                        }
                    }
                }
            }
            .navigationTitle("Paramètres")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Fermer") { dismiss() }
                }
            }
            .alert("Supprimer le compte", isPresented: $showingDeleteAccount) {
                Button("Annuler", role: .cancel) {}
                Button("Supprimer", role: .destructive) {
                    Task {
                        try? await authService.deleteAccount()
                        dismiss()
                    }
                }
            } message: {
                Text("Cette action est irréversible. Toutes vos données seront supprimées définitivement.")
            }
        }
    }
}

struct ThemeSettingsView: View {
    var body: some View {
        Text("Paramètres du thème")
    }
}

struct LanguageSettingsView: View {
    var body: some View {
        Text("Paramètres de langue")
    }
}

struct ChangePasswordView: View {
    var body: some View {
        Text("Changer le mot de passe")
    }
}

struct SessionsView: View {
    var body: some View {
        Text("Gérer les sessions")
    }
}

struct PersonalDataView: View {
    var body: some View {
        Text("Données personnelles")
    }
}

struct AboutView: View {
    var body: some View {
        Text("À propos de Natch")
    }
}

struct TermsView: View {
    var body: some View {
        Text("Conditions d'utilisation")
    }
}

struct PrivacyView: View {
    var body: some View {
        Text("Politique de confidentialité")
    }
}