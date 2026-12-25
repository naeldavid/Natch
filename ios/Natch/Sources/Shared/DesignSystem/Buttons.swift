import SwiftUI

/// Primary button style - Main CTAs
struct PrimaryButtonStyle: ButtonStyle {
    var isLoading = false
    var isDisabled = false
    var fullWidth = true
    var size: ButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(size.font)
            .foregroundColor(.textInverse)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .frame(height: size.height)
            .background(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .fill(backgroundColor(for: configuration))
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1.0)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
            .opacity(isDisabled || isLoading ? 0.6 : 1.0)
            .overlay {
                if isLoading {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: .textInverse))
                        .scaleEffect(0.8)
                }
            }
            .onTapGesture {
                if !isDisabled && !isLoading {
                    UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                }
            }
    }

    private func backgroundColor(for configuration: Configuration) -> Color {
        if isDisabled || isLoading {
            return .primary
        }
        return configuration.isPressed ? .primaryHover : .primary
    }
}

/// Secondary button style - Alternative actions
struct SecondaryButtonStyle: ButtonStyle {
    var isDisabled = false
    var fullWidth = true
    var size: ButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(size.font)
            .foregroundColor(.primary)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .frame(height: size.height)
            .background(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .fill(Color.surface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .stroke(configuration.isPressed ? Color.borderStrong : Color.border, lineWidth: 1.5)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1.0)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
            .opacity(isDisabled ? 0.5 : 1.0)
            .onTapGesture {
                if !isDisabled {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
            }
    }
}

/// Tertiary/Text button style - Low emphasis
struct TertiaryButtonStyle: ButtonStyle {
    var isDisabled = false
    var size: ButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(size.font)
            .foregroundColor(.primary)
            .frame(height: size.height)
            .padding(.horizontal, size == .small ? Spacing.sm : Spacing.md)
            .background(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .fill(configuration.isPressed ? Color.surfaceHover : Color.clear)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1.0)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
            .opacity(isDisabled ? 0.5 : 1.0)
            .onTapGesture {
                if !isDisabled {
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                }
            }
    }
}

/// Destructive button style
struct DestructiveButtonStyle: ButtonStyle {
    var isLoading = false
    var fullWidth = true
    var size: ButtonSize = .regular

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(size.font)
            .foregroundColor(.textInverse)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .frame(height: size.height)
            .background(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .fill(configuration.isPressed ? Color.error : Color.errorLight)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1.0)
            .animation(.easeOut(duration: 0.1), value: configuration.isPressed)
            .opacity(isDisabled || isLoading ? 0.6 : 1.0)
            .overlay {
                if isLoading {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: .textInverse))
                        .scaleEffect(0.8)
                }
            }
            .onTapGesture {
                if !isDisabled && !isLoading {
                    UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
                }
            }
    }
}

/// Button sizes
enum ButtonSize {
    case large   // 56pt, title3
    case regular // 48pt, body
    case small   // 40pt, callout

    var height: CGFloat {
        switch self {
        case .large: return 56
        case .regular: return 48
        case .small: return 40
        }
    }

    var font: Font {
        switch self {
        case .large: return .nTitle3
        case .regular: return .nBody
        case .small: return .nCallout
        }
    }
}

/// Button style extensions
extension View {
    func primaryButton(isLoading: Bool = false, isDisabled: Bool = false, fullWidth: Bool = true, size: ButtonSize = .regular) -> some View {
        self.buttonStyle(PrimaryButtonStyle(isLoading: isLoading, isDisabled: isDisabled, fullWidth: fullWidth, size: size))
    }

    func secondaryButton(isDisabled: Bool = false, fullWidth: Bool = true, size: ButtonSize = .regular) -> some View {
        self.buttonStyle(SecondaryButtonStyle(isDisabled: isDisabled, fullWidth: fullWidth, size: size))
    }

    func tertiaryButton(isDisabled: Bool = false, size: ButtonSize = .regular) -> some View {
        self.buttonStyle(TertiaryButtonStyle(isDisabled: isDisabled, size: size))
    }

    func destructiveButton(isLoading: Bool = false, fullWidth: Bool = true, size: ButtonSize = .regular) -> some View {
        self.buttonStyle(DestructiveButtonStyle(isLoading: isLoading, fullWidth: fullWidth, size: size))
    }
}