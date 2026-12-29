import SwiftUI

@MainActor
final class ProviderReviewsViewModel: ObservableObject {
    @Published var reviews: [ReviewListItem] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var respondingReviewId: String?
    @Published var actionError: APIError?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = reviews.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            reviews = try await container.reviews.providerReviews()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func respond(to review: ReviewListItem, response: String) async {
        respondingReviewId = review.id
        actionError = nil
        defer { respondingReviewId = nil }
        do {
            try await container.reviews.respond(review.id, response: response)
            await load()
        } catch {
            actionError = error as? APIError ?? .network(error)
        }
    }

    var averageRating: Double {
        guard !reviews.isEmpty else { return 0 }
        return Double(reviews.reduce(0) { $0 + $1.rating }) / Double(reviews.count)
    }
}

struct ProviderReviewsView: View {
    @StateObject private var viewModel: ProviderReviewsViewModel
    @State private var respondingReview: ReviewListItem?
    @State private var responseText = ""

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: ProviderReviewsViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.reviews.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.reviews.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.reviews.isEmpty {
                EmptyState(
                    title: "Aucun avis",
                    description: "Les avis de vos clients apparaîtront ici.",
                    systemImage: "star"
                )
            } else {
                list
            }
        }
        .navigationTitle("Mes avis")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
        .sheet(item: $respondingReview) { review in
            respondSheet(review)
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                HStack {
                    RatingStars(rating: viewModel.averageRating, showValue: true)
                    Spacer()
                    Text("\(viewModel.reviews.count) avis")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }
                .padding(.bottom, Spacing.sm)

                if let error = viewModel.actionError {
                    ErrorBanner(message: error.errorDescription ?? "Erreur")
                }

                ForEach(viewModel.reviews) { review in
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        ReviewRow(review: review)

                        if review.hasProviderResponse {
                            // Response is shown inside ReviewRow.
                        } else {
                            Button {
                                respondingReview = review
                                responseText = ""
                            } label: {
                                Label("Répondre", systemImage: "bubble.right")
                                    .nFootnote
                                    .foregroundColor(.brand)
                            }
                            .disabled(viewModel.respondingReviewId == review.id)
                        }
                    }
                }
            }
            .padding(Spacing.screenPadding)
        }
    }

    private func respondSheet(_ review: ReviewListItem) -> some View {
        NavigationStack {
            Form {
                Section("Avis de \(review.authorName)") {
                    RatingStars(rating: Double(review.rating))
                    if let comment = review.commentFr, !comment.isEmpty {
                        Text(comment)
                            .nFootnote
                            .foregroundColor(.textSecondary)
                    }
                }
                Section {
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text("Votre réponse").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                        TextEditor(text: $responseText)
                            .frame(height: 100)
                            .padding(8)
                            .background(Color.surface)
                            .nClip(CornerRadius.sm)
                            .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                    }
                }
                Section {
                    NatchButton(
                        "Publier la réponse",
                        isLoading: viewModel.respondingReviewId == review.id,
                        isDisabled: responseText.nIsBlank
                    ) {
                        Task {
                            await viewModel.respond(to: review, response: responseText.nTrimmed)
                            respondingReview = nil
                        }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Répondre")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.medium])
    }
}

// MARK: - Edit provider profile

@MainActor
final class EditProviderProfileViewModel: ObservableObject {
    @Published var businessName = ""
    @Published var description = ""
    @Published var phone = ""
    @Published var city = ""
    @Published var address = ""
    @Published var yearsExperience = ""
    @Published var coverageAreasText = ""
    @Published var isLoading = false
    @Published var isSaving = false
    @Published var error: APIError?
    @Published var saveError: APIError?
    @Published var didSave = false
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        guard !hasLoaded else { return }
        isLoading = true
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            let profile = try await container.providers.myProfile()
            businessName = profile.businessName
            description = profile.description ?? ""
            phone = profile.phone ?? ""
            city = profile.city ?? ""
            address = profile.address ?? ""
            yearsExperience = profile.yearsExperience.map(String.init) ?? ""
            coverageAreasText = profile.coverageAreas?.joined(separator: ", ") ?? ""
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func save() async {
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        do {
            let input = UpdateProviderProfileInput(
                businessName: businessName.nTrimmed.isEmpty ? nil : businessName.nTrimmed,
                description: description.nTrimmed.isEmpty ? nil : description.nTrimmed,
                phone: phone.nTrimmed.isEmpty ? nil : phone.nTrimmed,
                city: city.nTrimmed.isEmpty ? nil : city.nTrimmed,
                address: address.nTrimmed.isEmpty ? nil : address.nTrimmed,
                yearsExperience: Int(yearsExperience),
                coverageAreas: coverageAreasText
                    .split(separator: ",")
                    .map { $0.trimmingCharacters(in: .whitespaces) }
                    .filter { !$0.isEmpty }
            )
            _ = try await container.providers.updateMyProfile(input)
            didSave = true
        } catch {
            saveError = error as? APIError ?? .network(error)
        }
    }
}

struct EditProviderProfileView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: EditProviderProfileViewModel

    init(container: ServiceContainer = .shared) {
        _viewModel = StateObject(wrappedValue: EditProviderProfileViewModel(container: container))
    }

    var body: some View {
        Group {
            if viewModel.isLoading {
                LoadingState()
            } else if let error = viewModel.error {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else {
                form
            }
        }
        .navigationTitle("Profil professionnel")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task { await viewModel.load() }
        .onChange(of: viewModel.didSave) { saved in
            if saved { dismiss() }
        }
    }

    private var form: some View {
        Form {
            Section("Entreprise") {
                NatchTextField(title: "Nom commercial", text: $viewModel.businessName, placeholder: "ex. Awa Services")
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text("Description").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                    TextEditor(text: $viewModel.description)
                        .frame(height: 100)
                        .padding(8)
                        .background(Color.surface)
                        .nClip(CornerRadius.sm)
                        .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                }
                NatchTextField(title: "Téléphone professionnel", text: $viewModel.phone, placeholder: "+221 …", keyboard: .phonePad)
                NatchTextField(title: "Ville", text: $viewModel.city, placeholder: "Dakar")
                NatchTextField(title: "Adresse", text: $viewModel.address, placeholder: "Facultatif")
            }

            Section("Expertise") {
                NatchTextField(title: "Années d'expérience", text: $viewModel.yearsExperience, placeholder: "ex. 5", keyboard: .numberPad)
                NatchTextField(title: "Zones couvertes", text: $viewModel.coverageAreasText, placeholder: "Dakar, Thiès, Saint-Louis (séparées par des virgules)")
            }

            if let error = viewModel.saveError {
                Section {
                    ErrorBanner(message: error.errorDescription ?? "Erreur")
                }
            }

            Section {
                NatchButton(
                    "Enregistrer",
                    isLoading: viewModel.isSaving,
                    isDisabled: viewModel.businessName.nIsBlank
                ) {
                    Task { await viewModel.save() }
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.background)
    }
}

// MARK: - Become provider

struct BecomeProviderView: View {
    @EnvironmentObject private var container: ServiceContainer
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss

    @State private var businessName = ""
    @State private var description = ""
    @State private var phone = ""
    @State private var city = ""
    @State private var address = ""
    @State private var yearsExperience = ""
    @State private var isSubmitting = false
    @State private var error: APIError?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text("Devenez prestataire sur Natch : créez votre profil professionnel, publiez vos services et gérez vos réservations. Votre identité sera vérifiée par notre équipe avant la publication.")
                        .nFootnote
                        .foregroundColor(.textSecondary)
                }

                Section("Entreprise") {
                    NatchTextField(title: "Nom commercial *", text: $businessName, placeholder: "ex. Awa Services")
                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text("Description")
                            .nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                        TextEditor(text: $description)
                            .frame(height: 90)
                            .padding(8)
                            .background(Color.surface)
                            .nClip(CornerRadius.sm)
                            .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                    }
                    NatchTextField(title: "Téléphone professionnel", text: $phone, placeholder: "+221 …", keyboard: .phonePad)
                    NatchTextField(title: "Ville", text: $city, placeholder: "Dakar")
                    NatchTextField(title: "Adresse", text: $address, placeholder: "Facultatif")
                    NatchTextField(title: "Années d'expérience", text: $yearsExperience, placeholder: "ex. 5", keyboard: .numberPad)
                }

                if let error {
                    Section {
                        ErrorBanner(message: error.errorDescription ?? "Erreur")
                    }
                }

                Section {
                    NatchButton(
                        "Créer mon profil prestataire",
                        isLoading: isSubmitting,
                        isDisabled: businessName.nIsBlank
                    ) {
                        Task { await submit() }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle("Devenir prestataire")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                }
            }
        }
    }

    private func submit() async {
        isSubmitting = true
        error = nil
        defer { isSubmitting = false }
        do {
            _ = try await container.providers.becomeProvider(
                BecomeProviderInput(
                    businessName: businessName.nTrimmed,
                    description: description.nTrimmed.isEmpty ? nil : description.nTrimmed,
                    phone: phone.nTrimmed.isEmpty ? nil : phone.nTrimmed,
                    city: city.nTrimmed.isEmpty ? nil : city.nTrimmed,
                    address: address.nTrimmed.isEmpty ? nil : address.nTrimmed,
                    yearsExperience: Int(yearsExperience),
                    coverageAreas: nil
                )
            )
            await container.refreshCurrentUser()
            router.providerMode = true
            dismiss()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}