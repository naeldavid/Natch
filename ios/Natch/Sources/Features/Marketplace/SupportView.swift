import SwiftUI

struct SupportView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var subject = ""
    @State private var description = ""
    @State private var selectedCategory = "Autre"
    @State private var isSubmitting = false
    @State private var showingSuccess = false
    
    private let categories = [
        "Facturation", "Technique", "Compte", "Litige", "Autre"
    ]
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Sujet") {
                    TextField("Résumé du problème", text: $subject)
                }
                
                Section("Catégorie") {
                    Picker("Catégorie", selection: $selectedCategory) {
                        ForEach(categories, id: \.self) { category in
                            Text(category).tag(category)
                        }
                    }
                }
                
                Section("Description") {
                    TextEditor(text: $description)
                        .frame(minHeight: 150)
                }
            }
            .navigationTitle("Support")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annuler") { dismiss() }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Envoyer") {
                        submitTicket()
                    }
                    .disabled(isSubmitting || subject.isEmpty || description.isEmpty)
                }
            }
            .alert("Ticket envoyé", isPresented: $showingSuccess) {
                Button("OK") { dismiss() }
            } message: {
                Text("Votre demande a bien été envoyée. Nous vous répondrons dans les plus brefs délais.")
            }
        }
    }
    
    private func submitTicket() {
        isSubmitting = true
        // Submit to backend
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
            isSubmitting = false
            showingSuccess = true
        }
    }
}