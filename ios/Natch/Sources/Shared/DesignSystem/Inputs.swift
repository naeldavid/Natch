import SwiftUI

/// Standard text field style
struct StandardTextFieldStyle: TextFieldStyle {
    var hasError = false
    var isFocused = false
    
    func _body(configuration: TextField<_Label>) -> some View {
        configuration
            .font(.nBody)
            .padding(.horizontal, Spacing.lg)
            .padding(.vertical, Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.sm)
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .stroke(borderColor, lineWidth: hasError || isFocused ? 2 : 1)
            )
            .animation(.easeInOut(duration: 0.15), value: isFocused)
            .animation(.easeInOut(duration: 0.15), value: hasError)
    }
    
    private var borderColor: Color {
        if hasError { return .error }
        if isFocused { return .primary }
        return .border
    }
}

/// Search field style
struct SearchFieldStyle: TextFieldStyle {
    var hasText = false
    var onClear: (() -> Void)?
    
    func _body(configuration: TextField<_Label>) -> some View {
        HStack(spacing: Spacing.sm) {
            Image.system(AppIcon.search, size: IconSize.md)
                .foregroundColor(.textTertiary)
            
            configuration
                .font(.nBody)
                .foregroundColor(.textPrimary)
            
            if hasText {
                Button(action: { onClear?() }) {
                    Image.system(AppIcon.xmark, size: IconSize.sm)
                        .foregroundColor(.textTertiary)
                }
                .buttonStyle(PlainButtonStyle())
            }
        }
        .padding(.horizontal, Spacing.lg)
        .padding(.vertical, Spacing.md)
        .background(Color.surfaceHover)
        .cornerRadius(CornerRadius.sm)
    }
}

/// Secure field with toggle
struct SecureFieldWithToggle: View {
    @Binding var text: String
    @State private var isSecure = true
    var placeholder: String
    var hasError = false
    var isFocused = false
    var label: String?
    var errorMessage: String?
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            if let label = label {
                Text(label)
                    .font(.nCaption1)
                    .foregroundColor(.textSecondary)
            }
            
            HStack {
                Group {
                    if isSecure {
                        SecureField(placeholder, text: $text)
                    } else {
                        TextField(placeholder, text: $text)
                    }
                }
                .font(.nBody)
                .foregroundColor(.textPrimary)
                .textContentType(.password)
                
                Button(action: { isSecure.toggle() }) {
                    Image.system(isSecure ? "eye.slash" : "eye", size: IconSize.md)
                        .foregroundColor(.textTertiary)
                }
                .buttonStyle(PlainButtonStyle())
            }
            .padding(.horizontal, Spacing.lg)
            .padding(.vertical, Spacing.md)
            .background(Color.surface)
            .cornerRadius(CornerRadius.sm)
            .overlay(
                RoundedRectangle(cornerRadius: CornerRadius.sm)
                    .stroke(borderColor, lineWidth: hasError || isFocused ? 2 : 1)
            )
            .animation(.easeInOut(duration: 0.15), value: isFocused)
            .animation(.easeInOut(duration: 0.15), value: hasError)
            
            if let errorMessage = errorMessage {
                Text(errorMessage)
                    .font(.nCaption1)
                    .foregroundColor(.error)
            }
        }
    }
    
    private var borderColor: Color {
        if hasError { return .error }
        if isFocused { return .primary }
        return .border
    }
}

/// Form section header
struct FormSectionHeader: View {
    let title: String
    let subtitle: String?
    
    init(_ title: String, subtitle: String? = nil) {
        self.title = title
        self.subtitle = subtitle
    }
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            Text(title)
                .font(.nFootnote)
                .foregroundColor(.textTertiary)
                .textCase(.uppercase)
            
            if let subtitle = subtitle {
                Text(subtitle)
                    .font(.nCaption1)
                    .foregroundColor(.textTertiary)
            }
        }
        .padding(.horizontal, Spacing.screenPadding)
    }
}

/// Form field container with label and error
struct FormField<Content: View>: View {
    let label: String
    let isRequired: Bool
    let errorMessage: String?
    let content: Content
    
    init(
        label: String,
        isRequired: Bool = false,
        errorMessage: String? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self.label = label
        self.isRequired = isRequired
        self.errorMessage = errorMessage
        self.content = content()
    }
    
    var body: some View {
        VStack(alignment: .leading, spacing: Spacing.xs) {
            HStack(spacing: Spacing.xs) {
                Text(label)
                    .font(.nCaption1)
                    .foregroundColor(.textSecondary)
                
                if isRequired {
                    Text("*")
                        .font(.nCaption1)
                        .foregroundColor(.error)
                }
            }
            
            content
            
            if let errorMessage = errorMessage {
                Text(errorMessage)
                    .font(.nCaption1)
                    .foregroundColor(.error)
            }
        }
    }
}