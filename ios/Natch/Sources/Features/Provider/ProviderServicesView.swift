import SwiftUI

@MainActor
final class ProviderServicesViewModel: ObservableObject {
    @Published var services: [ServiceListItem] = []
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false
    @Published var actingServiceId: String?

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = services.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            services = try await container.catalog.myServices()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func toggleActive(_ service: ServiceListItem) async {
        guard let isActive = service.isActive else { return }
        actingServiceId = service.id
        defer { actingServiceId = nil }
        do {
            if isActive {
                try await container.catalog.deactivateService(service.id)
            } else {
                try await container.catalog.activateService(service.id)
            }
            await load()
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct ProviderServicesView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel = ProviderServicesViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.services.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.services.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.services.isEmpty {
                EmptyState(
                    title: "Aucun service",
                    description: "Créez votre premier service pour commencer à recevoir des demandes.",
                    systemImage: "briefcase",
                    actionTitle: "Créer un service"
                ) {
                    router.openServiceEditor(serviceId: nil)
                }
            } else {
                list
            }
        }
        .navigationTitle("Mes services")
        .background(Color.background.ignoresSafeArea())
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    router.openServiceEditor(serviceId: nil)
                } label: {
                    Image.nSymbol("plus", size: 18)
                }
                .accessibilityLabel("Créer un service")
            }
        }
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: Spacing.md) {
                ForEach(viewModel.services) { service in
                    VStack(spacing: Spacing.sm) {
                        ProviderServiceRow(service: service) {
                            router.openServiceEditor(serviceId: service.id)
                        }
                        if let isActive = service.isActive {
                            HStack {
                                if isActive {
                                    NatchBadge(text: "Actif", tone: .success)
                                } else {
                                    NatchBadge(text: "Inactif", tone: .neutral)
                                }
                                Spacer()
                                Button {
                                    Task { await viewModel.toggleActive(service) }
                                } label: {
                                    Text(isActive ? "Désactiver" : "Activer")
                                        .nFootnote
                                        .foregroundColor(isActive ? .error : .brand)
                                }
                                .disabled(viewModel.actingServiceId == service.id)
                            }
                            .padding(.horizontal, 4)
                        }
                    }
                }
            }
            .padding(Spacing.screenPadding)
        }
    }
}

// MARK: - Service editor

@MainActor
final class ServiceEditorViewModel: ObservableObject {
    @Published var categories: [Category] = []
    @Published var isLoading = false
    @Published var isSaving = false
    @Published var error: APIError?
    @Published var saveError: APIError?
    @Published var didSave = false
    @Published var hasLoaded = false

    // Form state
    @Published var categoryId: String?
    @Published var titleFr = ""
    @Published var descriptionFr = ""
    @Published var pricingModel: PricingModel = .fixed
    @Published var basePrice = ""
    @Published var duration = ""
    @Published var packages: [PackageDraft] = []
    @Published var addOns: [AddOnDraft] = []
    @Published var imageUrls: [String] = [""]
    @Published var locationType: ServiceLocationType = .providerTravels
    @Published var locationCity = ""
    @Published var travelFee = ""

    struct PackageDraft: Identifiable, Equatable {
        let id = UUID()
        var nameFr = ""
        var descriptionFr = ""
        var price = ""
        var duration = ""
    }

    struct AddOnDraft: Identifiable, Equatable {
        let id = UUID()
        var nameFr = ""
        var price = ""
    }

    let serviceId: String?
    private let container: ServiceContainer
    var isEditing: Bool { serviceId != nil }

    init(serviceId: String?, container: ServiceContainer = .shared) {
        self.serviceId = serviceId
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
            categories = try await container.catalog.categories()
            if let serviceId {
                let service = try await container.catalog.serviceDetail(serviceId)
                categoryId = service.categoryId
                titleFr = service.titleFr
                descriptionFr = service.descriptionFr
                pricingModel = service.pricingModel
                basePrice = String(service.basePriceXof)
                duration = service.estimatedDurationMinutes.map(String.init) ?? ""
                packages = service.packages.map { pkg in
                    PackageDraft(nameFr: pkg.nameFr, descriptionFr: pkg.descriptionFr ?? "", price: String(pkg.priceXof), duration: pkg.durationMinutes.map(String.init) ?? "")
                }
                addOns = service.addOns.map { addOn in
                    AddOnDraft(nameFr: addOn.nameFr, price: String(addOn.priceXof))
                }
                let urls = service.images.map(\.imageUrl)
                imageUrls = urls.isEmpty ? [""] : urls
                if let location = service.locations.first {
                    locationType = location.locationType
                    locationCity = location.city ?? ""
                    travelFee = location.travelFeeXof > 0 ? String(location.travelFeeXof) : ""
                }
            }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    var isFormValid: Bool {
        !titleFr.nIsBlank
            && !descriptionFr.nIsBlank
            && categoryId != nil
            && Int(basePrice) != nil
            && (Int(basePrice) ?? 0) > 0
    }

    func save() async {
        guard isFormValid else { return }
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        do {
            let input = ServiceInput(
                categoryId: categoryId,
                titleFr: titleFr.nTrimmed,
                descriptionFr: descriptionFr.nTrimmed,
                pricingModel: pricingModel,
                basePriceXof: Int(basePrice),
                estimatedDurationMinutes: Int(duration),
                images: imageUrls
                    .map { $0.nTrimmed }
                    .filter { !$0.isEmpty }
                    .enumerated()
                    .map { index, url in
                        ServiceImageInput(imageUrl: url, altTextFr: nil, isPrimary: index == 0)
                    },
                packages: packages
                    .filter { !$0.nameFr.nIsBlank && Int($0.price) != nil }
                    .map { draft in
                        ServicePackageInput(
                            nameFr: draft.nameFr.nTrimmed,
                            descriptionFr: draft.descriptionFr.nTrimmed.isEmpty ? nil : draft.descriptionFr.nTrimmed,
                            priceXof: Int(draft.price) ?? 0,
                            durationMinutes: Int(draft.duration)
                        )
                    },
                addOns: addOns
                    .filter { !$0.nameFr.nIsBlank }
                    .map { draft in
                        ServiceAddOnInput(
                            nameFr: draft.nameFr.nTrimmed,
                            descriptionFr: nil,
                            priceXof: Int(draft.price)
                        )
                    },
                locations: [
                    ServiceLocationInput(
                        locationType: locationType,
                        city: locationCity.nTrimmed.isEmpty ? nil : locationCity.nTrimmed,
                        addressLine1: nil,
                        travelFeeXof: Int(travelFee),
                        isPrimary: true
                    )
                ]
            )
            if let serviceId {
                _ = try await container.catalog.updateService(serviceId, input)
            } else {
                _ = try await container.catalog.createService(input)
            }
            didSave = true
        } catch {
            saveError = error as? APIError ?? .network(error)
        }
    }

    func submitForReview() async {
        guard let serviceId else { return }
        isSaving = true
        saveError = nil
        defer { isSaving = false }
        do {
            try await container.catalog.submitServiceForReview(serviceId)
            didSave = true
        } catch {
            saveError = error as? APIError ?? .network(error)
        }
    }
}

struct ServiceEditorView: View {
    @EnvironmentObject private var router: AppRouter
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: ServiceEditorViewModel

    init(serviceId: String?, container: ServiceContainer = .shared) {
        self._viewModel = StateObject(wrappedValue: ServiceEditorViewModel(serviceId: serviceId, container: container))
    }

    var body: some View {
        NavigationStack {
            Group {
                if viewModel.isLoading, viewModel.categories.isEmpty, !viewModel.isEditing {
                    LoadingState()
                } else if let error = viewModel.error {
                    ErrorState(error: error) { Task { await viewModel.load() } }
                } else {
                    form
                }
            }
            .navigationTitle(viewModel.isEditing ? "Modifier le service" : "Nouveau service")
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

    private var form: some View {
        Form {
            Section("Informations") {
                Picker("Catégorie", selection: $viewModel.categoryId) {
                    Text("Sélectionner…").tag(String?.none)
                    ForEach(flattenedCategories, id: \.id) { category in
                        Text(category.nameFr).tag(String?.some(category.id))
                    }
                }
                NatchTextField(title: "Titre", text: $viewModel.titleFr, placeholder: "ex. Ménage professionnel à domicile")
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    Text("Description").nFootnote.fontWeight(.medium).foregroundColor(.textSecondary)
                    TextEditor(text: $viewModel.descriptionFr)
                        .frame(height: 100)
                        .padding(8)
                        .background(Color.surface)
                        .nClip(CornerRadius.sm)
                        .overlay(RoundedRectangle(cornerRadius: CornerRadius.sm).stroke(Color.border, lineWidth: 1))
                }
            }

            Section("Tarification") {
                Picker("Modèle", selection: $viewModel.pricingModel) {
                    ForEach([PricingModel.fixed, .hourly, .startingFrom], id: \.self) { model in
                        Text(model.displayName).tag(model)
                    }
                }
                NatchTextField(title: "Prix de base (FCFA)", text: $viewModel.basePrice, placeholder: "ex. 25000", keyboard: .numberPad)
                NatchTextField(title: "Durée estimée (minutes)", text: $viewModel.duration, placeholder: "ex. 120", keyboard: .numberPad)
            }

            Section {
                ForEach($viewModel.packages) { $package in
                    VStack(alignment: .leading, spacing: Spacing.sm) {
                        NatchTextField(title: "Nom de la formule", text: $package.nameFr, placeholder: "ex. Formule standard")
                        HStack(spacing: Spacing.md) {
                            NatchTextField(title: "Prix (FCFA)", text: $package.price, keyboard: .numberPad)
                            NatchTextField(title: "Durée (min)", text: $package.duration, keyboard: .numberPad)
                        }
                        NatchTextField(title: "Description (facultatif)", text: $package.descriptionFr)
                    }
                }
                .onDelete { indexSet in
                    viewModel.packages.remove(atOffsets: indexSet)
                }
                Button {
                    viewModel.packages.append(ServiceEditorViewModel.PackageDraft())
                } label: {
                    Label("Ajouter une formule", systemImage: "plus.circle")
                        .foregroundColor(.brand)
                }
            } header: {
                Text("Formules (facultatif)")
            }

            Section {
                ForEach($viewModel.addOns) { $addOn in
                    HStack {
                        NatchTextField(title: "Option", text: $addOn.nameFr, placeholder: "ex. Repassage")
                        NatchTextField(title: "Prix", text: $addOn.price, keyboard: .numberPad)
                    }
                }
                .onDelete { indexSet in
                    viewModel.addOns.remove(atOffsets: indexSet)
                }
                Button {
                    viewModel.addOns.append(ServiceEditorViewModel.AddOnDraft())
                } label: {
                    Label("Ajouter une option", systemImage: "plus.circle")
                        .foregroundColor(.brand)
                }
            } header: {
                Text("Options supplémentaires (facultatif)")
            }

            Section {
                ForEach(viewModel.imageUrls.indices, id: \.self) { index in
                    TextField("URL de l'image", text: $viewModel.imageUrls[index])
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled(true)
                        .font(.nFootnote)
                }
                .onDelete { indexSet in
                    viewModel.imageUrls.remove(atOffsets: indexSet)
                }
                Button {
                    viewModel.imageUrls.append("")
                } label: {
                    Label("Ajouter une image (URL)", systemImage: "plus.circle")
                        .foregroundColor(.brand)
                }
            } header: {
                Text("Images")
            } footer: {
                Text("Collez des URLs d'images déjà hébergées. Le premier URL est l'image principale.")
                    .font(.nCaption1)
            }

            Section("Lieu d'intervention") {
                Picker("Type", selection: $viewModel.locationType) {
                    Text("Le prestataire se déplace").tag(ServiceLocationType.providerTravels)
                    Text("Le client se déplace").tag(ServiceLocationType.customerVisits)
                    Text("À distance").tag(ServiceLocationType.remote)
                }
                if viewModel.locationType == .providerTravels {
                    NatchTextField(title: "Ville couverte", text: $viewModel.locationCity, placeholder: "Dakar")
                    NatchTextField(title: "Frais de déplacement (FCFA)", text: $viewModel.travelFee, placeholder: "0", keyboard: .numberPad)
                }
            }

            if let error = viewModel.saveError {
                Section {
                    ErrorBanner(message: error.errorDescription ?? "Erreur")
                }
            }

            Section {
                NatchButton(
                    viewModel.isEditing ? "Enregistrer" : "Créer le service",
                    isLoading: viewModel.isSaving,
                    isDisabled: !viewModel.isFormValid
                ) {
                    Task { await viewModel.save() }
                }

                if viewModel.isEditing {
                    NatchButton(
                        "Soumettre pour revue",
                        style: .secondary,
                        isLoading: viewModel.isSaving
                    ) {
                        Task { await viewModel.submitForReview() }
                    }
                    .listRowBackground(Color.clear)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.background)
    }

    private var flattenedCategories: [Category] {
        var result: [Category] = []
        for category in viewModel.categories {
            result.append(category)
            if let children = category.children {
                result.append(contentsOf: children)
            }
        }
        return result
    }
}