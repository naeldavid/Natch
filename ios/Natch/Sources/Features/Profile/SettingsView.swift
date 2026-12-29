import SwiftUI
import UIKit

struct SettingsView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss
    @State private var showDeleteConfirmation = false
    @State private var showPasswordSheet = false
    @State private var newPassword = ""
    @State private var isUpdatingPassword = false
    @State private var passwordError: APIError?
    @State private var isResendingVerification = false
    @State private var resendMessage: String?
    @State private var deleteError: APIError?

    private var appVersion: String {
        (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "—"
    }

    var body: some View {
        NavigationStack {
            List {
                Section("Compte") {
                    Button {
                        showPasswordSheet = true
                    } label: {
                        Label("Changer le mot de passe", systemImage: "lock")
                    }

                    if !(container.currentUser?.emailVerified ?? true) {
                        Button {
                            Task { await resendVerification() }
                        } label: {
                            Label(
                                isResendingVerification ? "Envoi…" : "Renvoyer l'email de vérification",
                                systemImage: "envelope"
                            )
                        }
                        .disabled(isResendingVerification)
                        if let message = resendMessage {
                            Text(message)
                                .nCaption1
                                .foregroundColor(.textSecondary)
                        }
                    }
                }

                Section("Apparence") {
                    HStack {
                        Text("Thème")
                        Spacer()
                        Text(themeLabel)
                            .foregroundColor(.textSecondary)
                    }
                    Text("L'application suit automatiquement le thème clair ou sombre de votre appareil.")
                        .nCaption1
                        .foregroundColor(.textTertiary)
                }

                Section("Paiements") {
                    HStack {
                        Text("Paiement en ligne")
                        Spacer()
                        if container.isPaymentsEnabled {
                            NatchBadge(text: "Disponible", tone: .success)
                        } else {
                            NatchBadge(text: "Bientôt disponible", tone: .neutral)
                        }
                    }
                    Text(container.isPaymentsEnabled
                         ? "Le paiement en ligne est activé."
                         : "Le paiement en ligne sera activé prochainement. Vous serez notifié.")
                        .nCaption1
                        .foregroundColor(.textTertiary)
                }

                Section("Assistance") {
                    Button {
                        router.sheet = .support
                    } label: {
                        Label("Contacter l'assistance", systemImage: "questionmark.circle")
                    }
                }

                Section("À propos") {
                    HStack {
                        Text("Version")
                        Spacer()
                        Text(appVersion)
                            .foregroundColor(.textSecondary)
                    }
                    HStack {
                        Text("Devise")
                        Spacer()
                        Text(container.publicConfig.platformCurrency ?? "XOF (FCFA)")
                            .foregroundColor(.textSecondary)
                    }
                }

                Section {
                    if let deleteError {
                        ErrorBanner(message: deleteError.errorDescription ?? "Erreur")
                    }
                    Button(role: .destructive) {
                        showDeleteConfirmation = true
                    } label: {
                        Label("Supprimer mon compte", systemImage: "trash")
                    }
                } footer: {
                    Text("La suppression de votre compte est définitive. Toutes vos données seront effacées.")
                        .font(.nCaption1)
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Paramètres")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
            .sheet(isPresented: $showPasswordSheet) {
                passwordSheet
            }
            .confirmationDialog(
                "Supprimer définitivement votre compte ?",
                isPresented: $showDeleteConfirmation,
                titleVisibility: .visible
            ) {
                Button("Supprimer mon compte", role: .destructive) {
                    Task { await deleteAccount() }
                }
            } message: {
                Text("Cette action est irréversible.")
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var themeLabel: String {
        switch UITraitCollection.current.userInterfaceStyle {
        case .dark: return "Sombre"
        case .light: return "Clair"
        default: return "Auto"
        }
    }

    private var passwordSheet: some View {
        NavigationStack {
            Form {
                Section {
                    NatchTextField(
                        title: "Nouveau mot de passe",
                        text: $newPassword,
                        placeholder: "8 caractères minimum",
                        secure: true,
                        autocapitalization: .never
                    )
                }
                if let passwordError {
                    Section {
                        ErrorBanner(message: passwordError.errorDescription ?? "Erreur")
                    }
                }
                Section {
                    NatchButton(
                        "Mettre à jour",
                        isLoading: isUpdatingPassword,
                        isDisabled: newPassword.count < 8
                    ) {
                        Task { await updatePassword() }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Nouveau mot de passe")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { showPasswordSheet = false }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func updatePassword() async {
        isUpdatingPassword = true
        passwordError = nil
        defer { isUpdatingPassword = false }
        do {
            try await container.auth.updatePassword(newPassword)
            newPassword = ""
            showPasswordSheet = false
        } catch {
            passwordError = error as? APIError ?? .network(error)
        }
    }

    private func resendVerification() async {
        isResendingVerification = true
        resendMessage = nil
        defer { isResendingVerification = false }
        do {
            try await container.auth.resendEmailVerification()
            resendMessage = "Email envoyé. Vérifiez votre boîte de réception."
        } catch {
            resendMessage = (error as? APIError)?.errorDescription ?? "Erreur"
        }
    }

    private func deleteAccount() async {
        deleteError = nil
        do {
            try await container.users.deleteAccount()
            container.currentUser = nil
            dismiss()
        } catch {
            deleteError = error as? APIError ?? .network(error)
        }
    }
}

// MARK: - Support (no fake ticket system — direct contact only)

struct SupportView: View {
    @Environment(\.dismiss) private var dismiss

    private let supportEmail = "support@natch.sn"
    private let supportPhone = "+221330000000"

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text("Notre équipe est là pour vous aider. Écrivez-nous ou appelez-nous — pas de formulaire intermédiaire.")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }

                Section {
                    Button {
                        if let url = URL(string: "mailto:\(supportEmail)?subject=Assistance%20Natch") {
                            UIApplication.shared.open(url)
                        }
                    } label: {
                        Label(supportEmail, systemImage: "envelope")
                    }

                    Button {
                        if let url = URL(string: "tel:\(supportPhone)") {
                            UIApplication.shared.open(url)
                        }
                    } label: {
                        Label(supportPhone, systemImage: "phone")
                    }
                } header: {
                    Text("Nous contacter")
                } footer: {
                    Text("Lundi – Samedi, 8h – 18h (GMT)")
                        .font(.nCaption1)
                }

                Section("Questions fréquentes") {
                    FAQRow(
                        question: "Comment réserver un service ?",
                        answer: "Choisissez un service, sélectionnez une formule et un créneau, puis confirmez. Le prestataire accepte votre demande avant le paiement."
                    )
                    FAQRow(
                        question: "Le paiement en ligne est-il disponible ?",
                        answer: "Le paiement en ligne est progressivement activé. Tant qu'il est indisponible, l'application l'affiche clairement — aucun paiement n'est simulé."
                    )
                    FAQRow(
                        question: "Comment devenir prestataire ?",
                        answer: "Depuis votre profil, touchez « Devenir prestataire », complétez le profil professionnel et soumettez vos documents pour vérification."
                    )
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Assistance")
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

struct FAQRow: View {
    let question: String
    let answer: String
    @State private var isExpanded = false

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) { isExpanded.toggle() }
            } label: {
                HStack {
                    Text(question)
                        .nSubheadline
                        .fontWeight(.medium)
                        .foregroundColor(.textPrimary)
                        .multilineTextAlignment(.leading)
                    Spacer()
                    Image.nSymbol(isExpanded ? "chevron.up" : "chevron.down", size: 13)
                        .foregroundColor(.textTertiary)
                }
            }
            if isExpanded {
                Text(answer)
                    .nFootnote
                    .foregroundColor(.textSecondary)
            }
        }
    }
}