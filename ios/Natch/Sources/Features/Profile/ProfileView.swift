import SwiftUI

/// The customer "Profil" tab: account, favorites, and app settings.
struct ProfileView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @State private var showSignOutConfirmation = false

    var body: some View {
        List {
            Section {
                HStack(spacing: Spacing.md) {
                    NatchAvatar(
                        imageURL: container.currentUser?.avatarURL,
                        initials: container.currentUser?.initials ?? "?",
                        size: 56
                    )
                    VStack(alignment: .leading, spacing: 4) {
                        Text(container.currentUser?.displayName ?? "Mon compte")
                            .nHeadline
                            .foregroundColor(.textPrimary)
                        Text(container.currentUser?.email ?? "")
                            .nFootnote
                            .foregroundColor(.textSecondary)
                        if container.currentUser?.emailVerified == false {
                            NatchBadge(text: "Email non vérifié", tone: .warning, systemImage: "exclamationmark.triangle.fill")
                        }
                    }
                    Spacer()
                }
                .listRowBackground(Color.clear)
            }

            Section {
                NavigationLink(value: CustomerRoute.favorites) {
                    Label("Mes favoris", systemImage: "heart")
                }
                NavigationLink(value: CustomerRoute.recentlyViewed) {
                    Label("Vus récemment", systemImage: "clock.arrow.circlepath")
                }
            } header: {
                Text("Activité")
            }

            Section("Compte") {
                Button {
                    router.sheet = .editProfile
                } label: {
                    Label("Modifier mon profil", systemImage: "person.crop.circle")
                }
                Button {
                    router.sheet = .addresses
                } label: {
                    Label("Mes adresses", systemImage: "mappin.and.ellipse")
                }
                Button {
                    router.sheet = .settings
                } label: {
                    Label("Paramètres", systemImage: "gearshape")
                }
            }

            if container.isProvider {
                Section {
                    Button {
                        router.providerMode = true
                    } label: {
                        Label("Espace prestataire", systemImage: "briefcase")
                            .foregroundColor(.brand)
                    }
                }
            } else {
                Section {
                    NavigationLink(value: CustomerRoute.becomeProvider) {
                        Label("Devenir prestataire", systemImage: "briefcase")
                    }
                }
            }

            Section {
                Button {
                    router.sheet = .support
                } label: {
                    Label("Assistance", systemImage: "questionmark.circle")
                }
            } header: {
                Text("À propos")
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
                Task { await container.signOut() }
            }
        }
    }
}