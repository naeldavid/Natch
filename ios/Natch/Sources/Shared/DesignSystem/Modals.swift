import SwiftUI

/// Bottom sheet presentation
struct BottomSheet<Content: View>: ViewModifier {
    @Binding var isPresented: Bool
    let height: Height
    let content: Content
    let onDismiss: (() -> Void)?
    
    enum Height {
        case medium    // ~50%
        case large     // ~75%
        case full      // ~95%
        case custom(CGFloat)
        
        var fraction: CGFloat {
            switch self {
            case .medium: return 0.5
            case .large: return 0.75
            case .full: return 0.95
            case .custom(let value): return value
            }
        }
    }
    
    init(
        isPresented: Binding<Bool>,
        height: Height = .large,
        onDismiss: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self._isPresented = isPresented
        self.height = height
        self.content = content()
        self.onDismiss = onDismiss
    }
    
    func body(content: Content) -> some View {
        content
            .sheet(isPresented: $isPresented) {
                sheetContent
            }
    }
    
    private var sheetContent: some View {
        VStack(spacing: 0) {
            // Drag indicator
            Capsule()
                .fill(Color.border)
                .frame(width: 36, height: 5)
                .padding(.top, Spacing.md)
                .padding(.bottom, Spacing.sm)
            
            content
                .padding(.horizontal, Spacing.screenPadding)
                .padding(.bottom, Spacing.huge)
        }
        .background(Color.surface)
        .cornerRadius(CornerRadius.xl, corners: [.topLeft, .topRight])
        .presentationDetents([.fraction(height.fraction)])
        .presentationDragIndicator(.hidden)
        .interactiveDismissDisabled(false)
        .onDismiss(perform: onDismiss)
    }
}

/// Full screen modal
struct FullScreenModal<Content: View>: ViewModifier {
    @Binding var isPresented: Bool
    let title: String
    let content: Content
    let onDismiss: (() -> Void)?
    let leadingAction: (() -> Void)?
    let trailingAction: (() -> Void)?
    let leadingTitle: String?
    let trailingTitle: String?
    
    init(
        isPresented: Binding<Bool>,
        title: String,
        leadingTitle: String? = nil,
        leadingAction: (() -> Void)? = nil,
        trailingTitle: String? = nil,
        trailingAction: (() -> Void)? = nil,
        onDismiss: (() -> Void)? = nil,
        @ViewBuilder content: () -> Content
    ) {
        self._isPresented = isPresented
        self.title = title
        self.content = content()
        self.onDismiss = onDismiss
        self.leadingAction = leadingAction
        self.trailingAction = trailingAction
        self.leadingTitle = leadingTitle
        self.trailingTitle = trailingTitle
    }
    
    func body(content: Content) -> some View {
        content
            .fullScreenCover(isPresented: $isPresented) {
                NavigationStack {
                    self.content
                        .navigationTitle(title)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar {
                            if let leadingTitle = leadingTitle, let leadingAction = leadingAction {
                                ToolbarItem(placement: .cancellationAction) {
                                    Button(leadingTitle, action: leadingAction)
                                }
                            }
                            if let trailingTitle = trailingTitle, let trailingAction = trailingAction {
                                ToolbarItem(placement: .confirmationAction) {
                                    Button(trailingTitle, action: trailingAction)
                                }
                            }
                        }
                }
                .onDismiss(perform: onDismiss)
            }
    }
}

/// Alert presenter
struct AlertPresenter<Content: View>: ViewModifier {
    @Binding var isPresented: Bool
    let title: String
    let message: String
    let primaryButton: AlertButton
    let secondaryButton: AlertButton?
    let content: Content
    
    struct AlertButton {
        let title: String
        let role: ButtonRole?
        let action: () -> Void
        
        static func destructive(_ title: String, action: @escaping () -> Void) -> AlertButton {
            AlertButton(title: title, role: .destructive, action: action)
        }
        
        static func cancel(_ title: String = "Annuler", action: @escaping () -> Void = {}) -> AlertButton {
            AlertButton(title: title, role: .cancel, action: action)
        }
        
        static func defaultButton(_ title: String, action: @escaping () -> Void) -> AlertButton {
            AlertButton(title: title, role: nil, action: action)
        }
    }
    
    func body(content: Content) -> some View {
        content
            .alert(title, isPresented: $isPresented) {
                Button(primaryButton.title, role: primaryButton.role, action: primaryButton.action)
                if let secondaryButton = secondaryButton {
                    Button(secondaryButton.title, role: secondaryButton.role, action: secondaryButton.action)
                }
            } message: {
                Text(message)
            }
    }
}

/// Confirmation dialog (action sheet)
struct ConfirmationDialog<Content: View>: ViewModifier {
    @Binding var isPresented: Bool
    let title: String
    let message: String?
    let actions: [DialogAction]
    let content: Content
    
    struct DialogAction {
        let title: String
        let role: ButtonRole?
        let action: () -> Void
        
        static func destructive(_ title: String, action: @escaping () -> Void) -> DialogAction {
            DialogAction(title: title, role: .destructive, action: action)
        }
        
        static func cancel(_ title: String = "Annuler", action: @escaping () -> Void = {}) -> DialogAction {
            DialogAction(title: title, role: .cancel, action: action)
        }
        
        static func defaultButton(_ title: String, action: @escaping () -> Void) -> DialogAction {
            DialogAction(title: title, role: nil, action: action)
        }
    }
    
    func body(content: Content) -> some View {
        content
            .confirmationDialog(title, isPresented: $isPresented, titleVisibility: .visible) {
                ForEach(actions.indices, id: \.self) { index in
                    let action = actions[index]
                    Button(action.title, role: action.role, action: action.action)
                }
            } message: {
                if let message = message {
                    Text(message)
                }
            }
    }
}

extension View {
    func bottomSheet<Content: View>(
        isPresented: Binding<Bool>,
        height: BottomSheet<Content>.Height = .large,
        onDismiss: (() -> Void)? = nil,
        @ViewBuilder content: @escaping () -> Content
    ) -> some View {
        modifier(BottomSheet(isPresented: isPresented, height: height, onDismiss: onDismiss, content: content))
    }
    
    func fullScreenModal(
        isPresented: Binding<Bool>,
        title: String,
        leadingTitle: String? = nil,
        leadingAction: (() -> Void)? = nil,
        trailingTitle: String? = nil,
        trailingAction: (() -> Void)? = nil,
        onDismiss: (() -> Void)? = nil,
        @ViewBuilder content: @escaping () -> some View
    ) -> some View {
        modifier(FullScreenModal(
            isPresented: isPresented,
            title: title,
            leadingTitle: leadingTitle,
            leadingAction: leadingAction,
            trailingTitle: trailingTitle,
            trailingAction: trailingAction,
            onDismiss: onDismiss,
            content: content
        ))
    }
    
    func alertPresenter(
        isPresented: Binding<Bool>,
        title: String,
        message: String,
        primaryButton: AlertPresenter<AnyView>.AlertButton,
        secondaryButton: AlertPresenter<AnyView>.AlertButton? = nil
    ) -> some View {
        modifier(AlertPresenter(
            isPresented: isPresented,
            title: title,
            message: message,
            primaryButton: primaryButton,
            secondaryButton: secondaryButton,
            content: AnyView(self)
        ))
    }
    
    func confirmationDialog(
        isPresented: Binding<Bool>,
        title: String,
        message: String? = nil,
        actions: [ConfirmationDialog<AnyView>.DialogAction]
    ) -> some View {
        modifier(ConfirmationDialog(
            isPresented: isPresented,
            title: title,
            message: message,
            actions: actions,
            content: AnyView(self)
        ))
    }
}