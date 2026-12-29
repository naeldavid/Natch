import SwiftUI

/// Provider experience: 5 tabs. Shown when the user is a provider and has
/// switched to provider mode (RootView decides). The backend remains the
/// authority — provider endpoints reject non-provider users regardless of UI.
struct ProviderTabView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter

    var body: some View {
        TabView(selection: $router.providerSelectedTab) {
            tabRoot(.dashboard, "Tableau", "square.grid.2x2.fill") {
                ProviderDashboardView()
            }
            tabRoot(.services, "Services", "briefcase.fill") {
                ProviderServicesView()
            }
            tabRoot(.bookings, "Réservations", "calendar") {
                ProviderBookingsView()
            }
            tabRoot(.earnings, "Gains", "banknote.fill") {
                ProviderEarningsView()
            }
            tabRoot(.profile, "Profil", "person.fill") {
                ProviderProfileTabView(container: container)
            }
        }
        .tint(.brand)
    }

    @ViewBuilder
    private func tabRoot(
        _ tab: ProviderTab,
        _ title: String,
        _ icon: String,
        @ViewBuilder content: () -> some View
    ) -> some View {
        NavigationStack(path: router.providerPathBinding(for: tab)) {
            content()
                .navigationDestination(for: ProviderRoute.self) { route in
                    ProviderRouteView(route: route)
                }
        }
        .tabItem { Label(title, systemImage: icon) }
        .tag(tab)
    }
}

/// Maps a provider drill-down route to its destination view.
struct ProviderRouteView: View {
    @EnvironmentObject private var container: ServiceContainer
    let route: ProviderRoute

    var body: some View {
        switch route {
        case .bookingDetail(let id):
            BookingDetailView(bookingId: id, container: container)
        case .availability:
            ProviderAvailabilityView(container: container)
        case .verification:
            ProviderVerificationView(container: container)
        case .paymentAccount:
            PaymentAccountView(container: container)
        case .reviews:
            ProviderReviewsView(container: container)
        case .editProfile:
            EditProviderProfileView(container: container)
        case .payouts, .transactionHistory:
            ProviderEarningsView(container: container)
        }
    }
}

/// The provider "Profil" tab: business settings, verification, payout account,
/// availability, reviews, and mode/account actions. The view model is created
/// with the injected container so it is unit-testable.
struct ProviderProfileTabView: View {
    @StateObject private var viewModel: ProviderProfileViewModel

    init(container: ServiceContainer) {
        _viewModel = StateObject(wrappedValue: ProviderProfileViewModel(container: container))
    }

    var body: some View {
        ProviderProfileTabContent(viewModel: viewModel)
    }
}

struct ProviderProfileTabContent: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @ObservedObject var viewModel: ProviderProfileViewModel

    var body: some View {
        List {
            Section {
                HStack(spacing: Spacing.md) {
                    NatchAvatar(
                        imageURL: viewModel.profile?.avatarURL,
                        initials: initials,
                        size: 56
                    )
                    VStack(alignment: .leading, spacing: 4) {
                        Text(viewModel.profile?.businessName ?? "Mon entreprise")
                            .nHeadline
                            .foregroundColor(.textPrimary)
                        if let status = viewModel.profile?.verificationStatus {
                            AnyStatusBadge(status)
                        }
                    }
                    Spacer()
                }
                .listRowBackground(Color.clear)
            }

            if let profile = viewModel.profile, !profile.verificationStatus.isVerified {
                Section {
                    NavigationLink(value: ProviderRoute.verification) {
                        Label("Faire vérifier mon compte", systemImage: "checkmark.seal")
                            .foregroundColor(.textPrimary)
                    }
                } footer: {
                    Text("Faites vérifier votre identité pour publier et vendre vos services.")
                        .font(.nCaption1)
                }
            }

            Section("Entreprise") {
                NavigationLink(value: ProviderRoute.editProfile) {
                    Label("Profil professionnel", systemImage: "building.2")
                }
                NavigationLink(value: ProviderRoute.availability) {
                    Label("Disponibilités", systemImage: "calendar.badge.clock")
                }
                NavigationLink(value: ProviderRoute.reviews) {
                    Label("Mes avis", systemImage: "star")
                }
            }

            Section("Paiements") {
                NavigationLink(value: ProviderRoute.paymentAccount) {
                    Label("Compte de paiement", systemImage: "creditcard")
                }
            }

            Section {
                Button {
                    router.providerMode = false
                    router.popProviderToRoot()
                } label: {
                    Label("Espace client", systemImage: "arrow.left.circle")
                        .foregroundColor(.brand)
                }
                Button(role: .destructive) {
                    Task {
                        await container.signOut()
                        router.providerMode = false
                    }
                } label: {
                    Label("Se déconnecter", systemImage: "arrow.right.square")
                }
            }
        }
        .navigationTitle("Profil")
        .task { await viewModel.load() }
        .scrollContentBackground(.hidden)
        .background(Color.background)
    }

    private var initials: String {
        let name = viewModel.profile?.businessName ?? "NP"
        let parts = name.split(separator: " ")
        let first = parts.first?.prefix(1) ?? "?"
        let second = parts.count > 1 ? parts[1].prefix(1) : ""
        return "\(first)\(second)".uppercased()
    }
}