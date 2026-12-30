import SwiftUI

// MARK: - Moderation status badge support

extension AdminModerationStatus: BadgeStatusProviding {
    var nBadgeLabel: String { displayName }

    var nBadgeTone: BadgeTone {
        switch self {
        case .draft: return .neutral
        case .pendingReview: return .warning
        case .approved: return .success
        case .rejected, .suspended: return .error
        }
    }
}

// MARK: - Stat card

struct AdminStatCard: View {
    let title: String
    let value: String
    let systemImage: String
    var hint: String?
    var tone: BadgeTone = .brand

    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            Image.nSymbol(systemImage, size: 16)
                .foregroundColor(tone.foreground)
                .frame(width: 32, height: 32)
                .background(tone.background)
                .clipShape(RoundedRectangle(cornerRadius: CornerRadius.sm))

            Text(value)
                .nTitle3
                .foregroundColor(.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.6)

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .nCaption1
                    .foregroundColor(.textSecondary)
                    .lineLimit(2)
                if let hint, !hint.isEmpty {
                    Text(hint)
                        .nCaption2
                        .foregroundColor(.textTertiary)
                        .lineLimit(1)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
        .nElevation1()
        .accessibilityElement(children: .combine)
        .accessibilityLabel(hint.map { "\(title) : \(value), \($0)" } ?? "\(title) : \(value)")
    }
}

// MARK: - Quick action

struct AdminQuickActionButton: View {
    let title: String
    let subtitle: String
    let systemImage: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: Spacing.md) {
                Image.nSymbol(systemImage, size: 17)
                    .foregroundColor(.brand)
                    .frame(width: 36, height: 36)
                    .background(Color.brandLight)
                    .clipShape(Circle())

                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .nHeadline
                        .foregroundColor(.textPrimary)
                    Text(subtitle)
                        .nCaption1
                        .foregroundColor(.textSecondary)
                        .multilineTextAlignment(.leading)
                }

                Spacer(minLength: Spacing.sm)

                Image.nSymbol("chevron.right", size: 13)
                    .foregroundColor(.textTertiary)
            }
            .padding(Spacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.surface)
            .nClip(CornerRadius.md)
            .nElevation1()
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(title). \(subtitle)")
    }
}

// MARK: - Reason / note sheet

/// Describes a privileged admin decision requiring an optional or mandatory
/// written reason. The sheet owns the input state and executes the mutation.
struct AdminReasonRequest: Identifiable {
    let id = UUID()
    let title: String
    let message: String?
    let placeholder: String
    let confirmTitle: String
    let requiresReason: Bool
    let isDestructive: Bool
    let action: (String) async throws -> Void
}

struct AdminReasonSheet: View {
    let request: AdminReasonRequest

    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    private var trimmed: String { text.nTrimmed }
    private var canSubmit: Bool {
        isSubmitting ? false : (!request.requiresReason || trimmed.count >= 3)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Spacing.lg) {
                    if let message = request.message {
                        Text(message)
                            .nBody
                            .foregroundColor(.textSecondary)
                    }

                    VStack(alignment: .leading, spacing: Spacing.xs) {
                        Text(request.requiresReason ? "Motif" : "Note (optionnel)")
                            .nFootnote
                            .fontWeight(.medium)
                            .foregroundColor(.textSecondary)

                        TextField(request.placeholder, text: $text, axis: .vertical)
                            .lineLimit(3...6)
                            .padding(Spacing.md)
                            .background(Color.surface)
                            .nClip(CornerRadius.sm)
                            .overlay(
                                RoundedRectangle(cornerRadius: CornerRadius.sm)
                                    .stroke(Color.border, lineWidth: 1)
                            )
                            .onChange(of: text) { _, newValue in
                                if newValue.count > 500 {
                                    text = String(newValue.prefix(500))
                                }
                            }

                        if request.requiresReason {
                            Text("\(trimmed.count)/500 · 3 caractères minimum")
                                .nCaption1
                                .foregroundColor(.textTertiary)
                        }
                    }

                    if let errorMessage {
                        ErrorBanner(message: errorMessage)
                    }

                    NatchButton(
                        request.confirmTitle,
                        style: request.isDestructive ? .destructive : .primary,
                        isLoading: isSubmitting,
                        isDisabled: !canSubmit
                    ) {
                        Task { await submit() }
                    }
                }
                .padding(Spacing.screenPadding)
            }
            .background(Color.background.ignoresSafeArea())
            .navigationTitle(request.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Annuler") { dismiss() }
                        .disabled(isSubmitting)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func submit() async {
        isSubmitting = true
        errorMessage = nil
        defer { isSubmitting = false }
        do {
            try await request.action(trimmed)
            dismiss()
        } catch {
            errorMessage = (error as? APIError)?.errorDescription ?? error.localizedDescription
        }
    }
}
