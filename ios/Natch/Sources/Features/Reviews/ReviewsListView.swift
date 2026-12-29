import SwiftUI

@MainActor
final class ReviewsListViewModel: ObservableObject {
    @Published var reviews: [ReviewListItem] = []
    @Published var cursor: String?
    @Published var hasMore = false
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    let serviceId: String
    private let container: ServiceContainer

    init(serviceId: String, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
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
            let page = try await container.reviews.list(serviceId: serviceId, cursor: cursor)
            if cursor == nil {
                reviews = page.data
            } else {
                reviews.append(contentsOf: page.data)
            }
            cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func loadMore() async {
        guard hasMore, !isLoading, let cursor else { return }
        do {
            let page = try await container.reviews.list(serviceId: serviceId, cursor: cursor)
            reviews.append(contentsOf: page.data)
            self.cursor = page.nextCursor
            hasMore = page.hasMore
        } catch {
            // Non-fatal.
        }
    }
}

struct ReviewsListView: View {
    @StateObject private var viewModel: ReviewsListViewModel

    init(serviceId: String, container: ServiceContainer = .shared) {
        self._viewModel = StateObject(wrappedValue: ReviewsListViewModel(serviceId: serviceId, container: container))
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
                    description: "Ce service n'a pas encore reçu d'avis.",
                    systemImage: "star"
                )
            } else {
                ScrollView {
                    LazyVStack(spacing: Spacing.md) {
                        ForEach(viewModel.reviews) { review in
                            ReviewRow(review: review)
                                .onAppear {
                                    if review.id == viewModel.reviews.last?.id {
                                        Task { await viewModel.loadMore() }
                                    }
                                }
                        }
                        if viewModel.hasMore {
                            LoadingState(label: "Chargement…")
                                .frame(height: 60)
                        }
                    }
                    .padding(Spacing.screenPadding)
                }
            }
        }
        .navigationTitle("Avis")
        .navigationBarTitleDisplayMode(.inline)
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
    }
}

// MARK: - Report a review

struct ReportReviewView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var reason: ReviewReportReason = .inappropriate
    @State private var details = ""
    @State private var isSubmitting = false
    @State private var error: APIError?

    let reviewId: String

    private let reasons: [(ReviewReportReason, String)] = [
        (.inappropriate, "Contenu inapproprié"),
        (.spam, "Spam ou publicité"),
        (.fake, "Faux avis"),
        (.harassment, "Harcèlement"),
        (.other, "Autre"),
    ]

    var body: some View {
        NavigationStack {
            Form {
                Section("Motif du signalement") {
                    ForEach(reasons, id: \.0) { item in
                        Button {
                            reason = item.0
                        } label: {
                            HStack {
                                Text(item.1)
                                    .foregroundColor(.textPrimary)
                                Spacer()
                                if reason == item.0 {
                                    Image.nSymbol("checkmark", size: 16)
                                        .foregroundColor(.brand)
                                }
                            }
                        }
                    }
                }

                Section {
                    TextField("Détails (facultatif)", text: $details, axis: .vertical)
                        .lineLimit(3...6)
                }

                if let error {
                    Section {
                        Text(error.errorDescription ?? "Erreur")
                            .foregroundColor(.error)
                    }
                }

                Section {
                    NatchButton(
                        "Envoyer le signalement",
                        isLoading: isSubmitting,
                        action: submit
                    )
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }
            }
            .navigationTitle("Signaler l'avis")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
        }
    }

    private func submit() {
        isSubmitting = true
        Task {
            defer { isSubmitting = false }
            do {
                try await ServiceContainer.shared.reviews.report(
                    reviewId,
                    ReportReviewInput(reason: reason, details: details.nTrimmed.isEmpty ? nil : details.nTrimmed)
                )
                dismiss()
            } catch {
                self.error = error as? APIError ?? .network(error)
            }
        }
    }
}