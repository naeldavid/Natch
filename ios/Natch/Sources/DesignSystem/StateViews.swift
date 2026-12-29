import SwiftUI

// MARK: - Loading

struct LoadingState: View {
    var label: String = "Chargement…"

    var body: some View {
        VStack(spacing: Spacing.md) {
            ProgressView()
                .controlSize(.large)
                .tint(.brand)
            Text(label)
                .nFootnote
                .foregroundColor(.textSecondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement()
        .accessibilityLabel(label)
    }
}

// MARK: - Error

struct ErrorState: View {
    let message: String
    var title: String = "Une erreur est survenue"
    var onRetry: (() -> Void)?

    init(error: APIError, title: String = "Une erreur est survenue", onRetry: (() -> Void)? = nil) {
        self.message = error.errorDescription ?? "Une erreur est survenue"
        self.title = title
        self.onRetry = onRetry
    }

    init(message: String, title: String = "Une erreur est survenue", onRetry: (() -> Void)? = nil) {
        self.message = message
        self.title = title
        self.onRetry = onRetry
    }

    var body: some View {
        VStack(spacing: Spacing.lg) {
            Image.nSymbol("exclamationmark.triangle.fill", size: 48)
                .foregroundColor(.error)
            VStack(spacing: Spacing.xs) {
                Text(title)
                    .nHeadline
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                Text(message)
                    .nBody
                    .foregroundColor(.textSecondary)
                    .multilineTextAlignment(.center)
            }
            if let onRetry {
                NatchButton("Réessayer", style: .secondary, action: onRetry)
            }
        }
        .padding(Spacing.xxl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Empty

struct EmptyState: View {
    let title: String
    var description: String?
    var systemImage: String = "tray"
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: Spacing.lg) {
            Image.nSymbol(systemImage, size: 56)
                .foregroundColor(.textTertiary)
            VStack(spacing: Spacing.xs) {
                Text(title)
                    .nHeadline
                    .foregroundColor(.textPrimary)
                    .multilineTextAlignment(.center)
                if let description {
                    Text(description)
                        .nBody
                        .foregroundColor(.textSecondary)
                        .multilineTextAlignment(.center)
                }
            }
            if let actionTitle, let action {
                NatchButton(actionTitle, style: .primary, action: action)
            }
        }
        .padding(Spacing.xxl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

// MARK: - Skeleton (loading placeholder)

struct SkeletonLine: View {
    var height: CGFloat = 14
    var maxWidth: CGFloat = .infinity
    @State private var animate = false

    var body: some View {
        RoundedRectangle(cornerRadius: CornerRadius.xs)
            .fill(Color.surfaceHover)
            .frame(height: height)
            .frame(maxWidth: maxWidth, alignment: .leading)
            .opacity(animate ? 0.6 : 1.0)
            .animation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true), value: animate)
            .onAppear { animate = true }
            .accessibilityHidden(true)
    }
}

struct SkeletonCard: View {
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.sm) {
            RoundedRectangle(cornerRadius: CornerRadius.md)
                .fill(Color.surfaceHover)
                .frame(height: 160)
            SkeletonLine(height: 16, maxWidth: 200)
            SkeletonLine(height: 12, maxWidth: 140)
        }
        .padding(Spacing.md)
        .background(Color.surface)
        .nClip(CornerRadius.md)
    }
}

// MARK: - State wrapper
//
// Renders loading → error → empty → content in that priority. Every data
// screen uses this so no screen is ever a blank rectangle.

struct StateWrapper<Content: View>: View {
    let isLoading: Bool
    var error: APIError?
    var isEmpty: Bool = false
    var onRetry: (() -> Void)?
    var loadingLabel: String = "Chargement…"
    var emptyTitle: String = "Aucune donnée"
    var emptyDescription: String?
    var emptyImage: String = "tray"
    @ViewBuilder var content: Content

    var body: some View {
        Group {
            if isLoading {
                LoadingState(label: loadingLabel)
            } else if let error {
                ErrorState(error: error, onRetry: onRetry)
            } else if isEmpty {
                EmptyState(
                    title: emptyTitle,
                    description: emptyDescription,
                    systemImage: emptyImage
                )
            } else {
                content
            }
        }
    }
}