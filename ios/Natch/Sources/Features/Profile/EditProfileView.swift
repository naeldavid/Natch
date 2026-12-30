import SwiftUI

@MainActor
final class EditProfileViewModel: ObservableObject {
    @Published var firstName = ""
    @Published var lastName = ""
    @Published var phone = ""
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
        if let user = container.currentUser {
            firstName = user.firstName ?? ""
            lastName = user.lastName ?? ""
            phone = user.phone ?? ""
        }
    }

    func save() async {
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        do {
            let updated = try await container.users.updateProfile(
                UpdateProfileInput(
                    firstName: firstName.nTrimmed.isEmpty ? nil : firstName.nTrimmed,
                    lastName: lastName.nTrimmed.isEmpty ? nil : lastName.nTrimmed,
                    phone: phone.nTrimmed.isEmpty ? nil : phone.nTrimmed
                )
            )
            container.currentUser = updated
            didSave = true
        } catch {
            saveError = error as? APIError ?? .network(error)
        }
    }
}

struct EditProfileView: View {
    @EnvironmentObject private var container: ServiceContainer
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel = EditProfileViewModel()

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isLoading {
                    LoadingState()
                } else {
                    Form {
                        Section("Informations personnelles") {
                            NatchTextField(title: "Prénom", text: $viewModel.firstName, placeholder: "Awa")
                            NatchTextField(title: "Nom", text: $viewModel.lastName, placeholder: "Diallo")
                            NatchTextField(title: "Téléphone", text: $viewModel.phone, placeholder: "+221 XX XXX XXX XXX", keyboard: .phonePad, autocapitalization: .never)
                        }

                        Section("Email") {
                            HStack {
                                Text(container.currentUser?.email ?? "—")
                                    .nBody
                                    .foregroundColor(.textSecondary)
                                Spacer()
                                if container.currentUser?.emailVerified ?? false {
                                    Image.nSymbol("checkmark.seal.fill", size: 16)
                                        .foregroundColor(.success)
                                } else {
                                    NatchBadge(text: "Non vérifié", tone: .warning)
                                }
                            }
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
                                isDisabled: !isDirty
                            ) {
                                Task { await viewModel.save() }
                            }
                        }
                    }
                    .scrollContentBackground(.hidden)
                    .background(Color.background)
                }
            }
            .navigationTitle("Modifier mon profil")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
            .task { await viewModel.load() }
            .onChange(of: viewModel.didSave) { _, saved in
                if saved { dismiss() }
            }
        }
    }

    private var isDirty: Bool {
        let user = container.currentUser
        return viewModel.firstName != (user?.firstName ?? "")
            || viewModel.lastName != (user?.lastName ?? "")
            || viewModel.phone != (user?.phone ?? "")
    }
}

// MARK: - Addresses

@MainActor
final class AddressesViewModel: ObservableObject {
    @Published var addresses: [Address] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = addresses.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            addresses = try await container.users.addresses()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func delete(_ address: Address) async {
        do {
            try await container.users.deleteAddress(address.id)
            addresses.removeAll { $0.id == address.id }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct AddressesView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel = AddressesViewModel()
    @State private var showAddSheet = false
    @State private var editingAddress: Address?

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isLoading, viewModel.addresses.isEmpty {
                    LoadingState()
                } else if let error = viewModel.error, viewModel.addresses.isEmpty {
                    ErrorState(error: error) { Task { await viewModel.load() } }
                } else if viewModel.addresses.isEmpty {
                    EmptyState(
                        title: "Aucune adresse",
                        description: "Enregistrez une adresse pour réserver plus vite.",
                        systemImage: "mappin.and.ellipse",
                        actionTitle: "Ajouter une adresse"
                    ) {
                        showAddSheet = true
                    }
                } else {
                    List {
                        ForEach(viewModel.addresses) { address in
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(address.displayTitle)
                                        .nSubheadline
                                        .fontWeight(.semibold)
                                        .foregroundColor(.textPrimary)
                                    if address.isDefault {
                                        NatchBadge(text: "Par défaut", tone: .brand)
                                    }
                                }
                                Text(address.fullAddress)
                                    .nFootnote
                                    .foregroundColor(.textSecondary)
                                if let phone = address.phone, !phone.isEmpty {
                                    Text(phone)
                                        .nFootnote
                                        .foregroundColor(.textTertiary)
                                }
                            }
                            .padding(.vertical, 4)
                            .swipeActions {
                                Button(role: .destructive) {
                                    Task { await viewModel.delete(address) }
                                } label: {
                                    Label("Supprimer", systemImage: "trash")
                                }
                                Button {
                                    editingAddress = address
                                    showAddSheet = true
                                } label: {
                                    Label("Modifier", systemImage: "pencil")
                                }
                                .tint(.brand)
                            }
                        }

                        Section {
                            Button {
                                editingAddress = nil
                                showAddSheet = true
                            } label: {
                                Label("Ajouter une adresse", systemImage: "plus.circle")
                                    .foregroundColor(.brand)
                            }
                        }
                    }
                    .scrollContentBackground(.hidden)
                    .background(Color.background)
                }
            }
            .navigationTitle("Mes adresses")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Fermer") { dismiss() }
                }
            }
            .task { await viewModel.load() }
            .sheet(isPresented: $showAddSheet) {
                AddressEditorView(address: editingAddress)
            }
        }
        .presentationDetents([.medium, .large])
    }
}

struct AddressEditorView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var label = ""
    @State private var recipientName = ""
    @State private var phone = ""
    @State private var addressLine1 = ""
    @State private var addressLine2 = ""
    @State private var city = ""
    @State private var region = ""
    @State private var isDefault = false
    @State private var isSaving = false
    @State private var error: APIError?

    var address: Address?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    NatchTextField(title: "Libellé", text: $label, placeholder: "Domicile, Bureau…")
                    NatchTextField(title: "Nom du contact", text: $recipientName, placeholder: "Facultatif")
                    NatchTextField(title: "Téléphone", text: $phone, placeholder: "+221 …", keyboard: .phonePad)
                }
                Section {
                    NatchTextField(title: "Adresse", text: $addressLine1, placeholder: "Rue, quartier…")
                    NatchTextField(title: "Complément", text: $addressLine2, placeholder: "Facultatif")
                    NatchTextField(title: "Ville", text: $city, placeholder: "Dakar")
                    NatchTextField(title: "Région", text: $region, placeholder: "Facultatif")
                }
                Section {
                    Toggle("Adresse par défaut", isOn: $isDefault)
                }
                if let error {
                    Section {
                        ErrorBanner(message: error.errorDescription ?? "Erreur")
                    }
                }
                Section {
                    NatchButton(
                        address == nil ? "Ajouter" : "Enregistrer",
                        isLoading: isSaving,
                        isDisabled: addressLine1.nIsBlank || city.nIsBlank
                    ) {
                        Task { await save() }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.background)
            .navigationTitle(address == nil ? "Nouvelle adresse" : "Modifier l'adresse")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                }
            }
            .onAppear(perform: prefill)
        }
    }

    private func prefill() {
        guard let address else { return }
        label = address.label ?? ""
        recipientName = address.recipientName ?? ""
        phone = address.phone ?? ""
        addressLine1 = address.addressLine1
        addressLine2 = address.addressLine2 ?? ""
        city = address.city
        region = address.region ?? ""
        isDefault = address.isDefault
    }

    private func save() async {
        isSaving = true
        error = nil
        defer { isSaving = false }
        do {
            let input = AddressInput(
                label: label.nTrimmed.isEmpty ? nil : label.nTrimmed,
                recipientName: recipientName.nTrimmed.isEmpty ? nil : recipientName.nTrimmed,
                phone: phone.nTrimmed.isEmpty ? nil : phone.nTrimmed,
                addressLine1: addressLine1.nTrimmed,
                addressLine2: addressLine2.nTrimmed.isEmpty ? nil : addressLine2.nTrimmed,
                city: city.nTrimmed,
                region: region.nTrimmed.isEmpty ? nil : region.nTrimmed,
                postalCode: nil,
                latitude: nil,
                longitude: nil,
                isDefault: isDefault
            )
            if let address {
                _ = try await ServiceContainer.shared.users.updateAddress(address.id, input)
            } else {
                _ = try await ServiceContainer.shared.users.createAddress(input)
            }
            dismiss()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}