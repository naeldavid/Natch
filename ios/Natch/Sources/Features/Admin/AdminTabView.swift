import SwiftUI

/// Admin experience: 5 tabs shown exclusively to accounts with the `admin`
/// role. Every endpoint is authorized server-side; this UI is a convenience
/// layer over `/admin/*` and never grants privileges on its own.
struct AdminTabView: View {
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        TabView(selection: $router.adminSelectedTab) {
            tabRoot(.dashboard, "Tableau", "square.grid.2x2.fill") {
                AdminDashboardView()
            }
            tabRoot(.users, "Utilisateurs", "person.2.fill") {
                AdminUsersView()
            }
            tabRoot(.moderation, "Modération", "checkmark.shield.fill") {
                AdminModerationView()
            }
            tabRoot(.bookings, "Réservations", "calendar") {
                AdminBookingsView()
            }
            tabRoot(.profile, "Profil", "person.crop.circle.fill") {
                AdminProfileView()
            }
        }
        .tint(.brand)
    }

    @ViewBuilder
    private func tabRoot(
        _ tab: AdminTab,
        _ title: String,
        _ icon: String,
        @ViewBuilder content: () -> some View
    ) -> some View {
        NavigationStack {
            content()
        }
        .tabItem { Label(title, systemImage: icon) }
        .tag(tab)
    }
}

/// The admin "Profil" tab: account summary and sign out.
struct AdminProfileView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @State private var showSignOutConfirmation = false

    var body: some View {
        List {
            Section {
                HStack(spacing: Spacing.md) {
                    NatchAvatar(
                        imageURL: container.currentUser?.avatarURL,
                        initials: container.currentUser?.initials ?? "A",
                        size: 56
                    )
                    VStack(alignment: .leading, spacing: 4) {
                        Text(container.currentUser?.displayName ?? "Administrateur")
                            .nHeadline
                            .foregroundColor(.textPrimary)
                        Text(container.currentUser?.email ?? "")
                            .nFootnote
                            .foregroundColor(.textSecondary)
                        NatchBadge(text: "Administrateur", tone: .brand, systemImage: "shield.fill")
                    }
                    Spacer()
                }
                .listRowBackground(Color.clear)
            }

            Section {
                LabeledContent("Rôle", value: "Administrateur")
                LabeledContent("Email", value: container.currentUser?.email ?? "—")
            } header: {
                Text("Compte")
            } footer: {
                Text("Les actions d'administration sont journalisées côté serveur.")
                    .font(.nCaption1)
            }

            Section {
                Button(role: .destructive) {
                    showSignOutConfirmation = true
                } label: {
                    Label("Se déconnecter", systemImage: "arrow.right.square")
                }
            }
        }
        .navigationTitle("Profil")
        .scrollContentBackground(.hidden)
        .background(Color.background)
        .confirmationDialog(
            "Se déconnecter ?",
            isPresented: $showSignOutConfirmation,
            titleVisibility: .visible
        ) {
            Button("Se déconnecter", role: .destructive) {
                Task {
                    router.adminSelectedTab = .dashboard
                    await container.signOut()
                }
            }
            Button("Annuler", role: .cancel) {}
        }
    }
}
