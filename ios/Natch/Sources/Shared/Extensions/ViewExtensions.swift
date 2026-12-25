import SwiftUI

// MARK: - Conditional View Modifiers

extension View {
    @ViewBuilder
    func `if`<TrueContent: View>(_ condition: Bool, transform: (Self) -> TrueContent) -> some View {
        if condition {
            transform(self)
        } else {
            self
        }
    }
    
    @ViewBuilder
    func `if`<TrueContent: View, FalseContent: View>(
        _ condition: Bool,
        ifTrue: (Self) -> TrueContent,
        ifFalse: (Self) -> FalseContent
    ) -> some View {
        if condition {
            ifTrue(self)
        } else {
            ifFalse(self)
        }
    }
}

// MARK: - Loading Overlay

extension View {
    func loadingOverlay(_ isLoading: Bool, message: String? = nil) -> some View {
        ZStack {
            self
                .disabled(isLoading)
                .blur(radius: isLoading ? 2 : 0)
            
            if isLoading {
                Color.black.opacity(0.3)
                    .ignoresSafeArea()
                    .transition(.opacity)
                
                VStack(spacing: Spacing.md) {
                    ProgressView()
                        .scaleEffect(1.5)
                        .progressViewStyle(CircularProgressViewStyle(tint: .primary))
                    
                    if let message = message {
                        Text(message)
                            .nCallout()
                            .foregroundColor(.textSecondary)
                    }
                }
                .padding(Spacing.xxl)
                .background(Color.surface)
                .cornerRadius(CornerRadius.lg)
                .elevation4()
                .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.2), value: isLoading)
    }
}

// MARK: - Error Alert

extension View {
    func errorAlert(_ error: Binding<String?>, retry: (() -> Void)? = nil) -> some View {
        alert("Erreur", isPresented: Binding(
            get: { error.wrappedValue != nil },
            set: { if !$0 { error.wrappedValue = nil } }
        )) {
            Button("OK") { error.wrappedValue = nil }
            if let retry = retry {
                Button("Réessayer", action: retry)
            }
        } message: {
            Text(error.wrappedValue ?? "")
        }
    }
}

// MARK: - Keyboard Handling

extension View {
    func hideKeyboardOnTap() -> some View {
        self.onTapGesture {
            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        }
    }
    
    func keyboardAdaptive() -> some View {
        self.modifier(KeyboardAdaptiveModifier())
    }
}

struct KeyboardAdaptiveModifier: ViewModifier {
    @State private var keyboardHeight: CGFloat = 0
    
    func body(content: Content) -> some View {
        content
            .padding(.bottom, keyboardHeight)
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { notification in
                if let keyboardFrame = notification.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect {
                    withAnimation(.easeOut(duration: 0.25)) {
                        keyboardHeight = keyboardFrame.height - (UIApplication.shared.windows.first?.safeAreaInsets.bottom ?? 0)
                    }
                }
            }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in
                withAnimation(.easeOut(duration: 0.25)) {
                    keyboardHeight = 0
                }
            }
    }
}

// MARK: - Safe Area

extension View {
    func ignoreSafeArea(_ edges: Edge.Set = .all) -> some View {
        self.ignoresSafeArea(edges)
    }
    
    func safeAreaInset(edge: VerticalEdge, spacing: CGFloat = 0, @ViewBuilder content: @escaping () -> some View) -> some View {
        self.modifier(SafeAreaInsetModifier(edge: edge, spacing: spacing, content: content))
    }
}

struct SafeAreaInsetModifier<Content: View>: ViewModifier {
    let edge: VerticalEdge
    let spacing: CGFloat
    let content: () -> Content
    
    func body(content: Content) -> some View {
        content
            .safeAreaInset(edge: edge == .top ? .top : .bottom, spacing: spacing, content: content)
    }
}

enum VerticalEdge {
    case top, bottom
}

// MARK: - Animation Helpers

extension View {
    func springAnimation(
        response: Double = 0.3,
        dampingFraction: Double = 0.8,
        blendDuration: Double = 0
    ) -> some View {
        self.animation(.spring(response: response, dampingFraction: dampingFraction, blendDuration: blendDuration), value: UUID())
    }
    
    func easeInOut(_ duration: Double = 0.2) -> some View {
        self.animation(.easeInOut(duration: duration), value: UUID())
    }
    
    func easeOut(_ duration: Double = 0.2) -> some View {
        self.animation(.easeOut(duration: duration), value: UUID())
    }
}

// MARK: - Accessibility

extension View {
    func accessibilityLabel(_ label: String) -> some View {
        self.accessibilityLabel(Text(label))
    }
    
    func accessibilityHint(_ hint: String) -> some View {
        self.accessibilityHint(Text(hint))
    }
    
    func accessibilityValue(_ value: String) -> some View {
        self.accessibilityValue(Text(value))
    }
}

// MARK: - Frame Helpers

extension View {
    func frame(maxWidth: CGFloat? = nil, maxHeight: CGFloat? = nil, alignment: Alignment = .center) -> some View {
        self.frame(maxWidth: maxWidth, maxHeight: maxHeight, alignment: alignment)
    }
    
    func fillWidth(_ alignment: Alignment = .center) -> some View {
        self.frame(maxWidth: .infinity, alignment: alignment)
    }
    
    func fillHeight(_ alignment: Alignment = .center) -> some View {
        self.frame(maxHeight: .infinity, alignment: alignment)
    }
    
    func fillFrame(_ alignment: Alignment = .center) -> some View {
        self.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
    }
}

// MARK: - Debug Helpers

extension View {
    func debugBorder(_ color: Color = .red, width: CGFloat = 1) -> some View {
        #if DEBUG
        return self.border(color, width: width)
        #else
        return self
        #endif
    }
    
    func debugPrint(_ message: String) -> some View {
        #if DEBUG
        let _ = print(message)
        #endif
        return self
    }
}