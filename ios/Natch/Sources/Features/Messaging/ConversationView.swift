import SwiftUI

struct ConversationView: View {
    let conversationId: String
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var messagingService: MessagingService
    @EnvironmentObject var authService: AuthService
    @State private var messages: [Message] = []
    @State private var messageText = ""
    @State private var isLoading = false
    @State private var isSending = false
    @State private var showingImagePicker = false
    @FocusState private var isInputFocused: Bool
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                VStack(spacing: 0) {
                    // Messages
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(spacing: Spacing.md) {
                                ForEach(messages) { message in
                                    MessageBubbleView(
                                        message: message,
                                        isFromCurrentUser: message.senderId == authService.currentUser?.id
                                    )
                                    .id(message.id)
                                }
                                
                                if isSending {
                                    HStack {
                                        Spacer()
                                        ProgressView()
                                            .padding(.trailing, Spacing.md)
                                    }
                                }
                            }
                            .padding(.horizontal, Spacing.screenPadding)
                            .padding(.vertical, Spacing.md)
                        }
                        .onChange(of: messages.count) { _, _ in
                            if let lastMessage = messages.last {
                                withAnimation(.easeOut(duration: 0.3)) {
                                    proxy.scrollTo(lastMessage.id, anchor: .bottom)
                                }
                            }
                        }
                        .onAppear {
                            if let lastMessage = messages.last {
                                proxy.scrollTo(lastMessage.id, anchor: .bottom)
                            }
                        }
                    }
                    
                    // Input bar
                    MessageInputBar(
                        text: $messageText,
                        isSending: isSending,
                        onSend: sendMessage,
                        onAttach: { showingImagePicker = true }
                    )
                    .focused($isInputFocused)
                }
            }
            .navigationTitle(conversationTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Menu {
                        Button("Appeler") {}
                        Button("Vider la conversation", role: .destructive) {}
                        Button("Signaler", role: .destructive) {}
                    } label: {
                        Image.system(AppIcon.ellipsis, size: IconSize.md)
                    }
                }
            }
        }
        .task {
            await loadMessages()
            messagingService.subscribeToConversation(conversationId)
        }
        .onDisappear {
            messagingService.unsubscribe()
        }
        .sheet(isPresented: $showingImagePicker) {
            ImagePickerSheet()
        }
    }
    
    private var conversationTitle: String {
        // Would get from conversation data
        "Conversation"
    }
    
    private func loadMessages() async {
        isLoading = true
        do {
            messages = try await container.messagingService.loadMessages(for: conversationId)
        } catch {
            // Handle error
        }
        isLoading = false
    }
    
    private func sendMessage() {
        guard !messageText.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        
        let text = messageText
        messageText = ""
        isSending = true
        
        Task {
            do {
                let request = SendMessageRequest(
                    content: text,
                    messageType: .text,
                    replyToMessageId: nil
                )
                let _ = try await container.messagingService.sendMessage(conversationId, request)
            } catch {
                // Handle error
                messageText = text // Restore on error
            }
            isSending = false
        }
    }
}

struct MessageBubbleView: View {
    let message: Message
    let isFromCurrentUser: Bool
    
    var body: some View {
        HStack(alignment: .bottom, spacing: Spacing.sm) {
            if isFromCurrentUser {
                Spacer(minLength: 50)
            }
            
            VStack(alignment: isFromCurrentUser ? .trailing : .leading, spacing: Spacing.xs) {
                if !isFromCurrentUser && message.messageType != .system {
                    Text(message.senderId) // Would be sender name
                        .nCaption2()
                        .foregroundColor(.textTertiary)
                }
                
                if message.messageType == .image, let imageUrl = message.imageURL {
                    AsyncImage(url: imageUrl) { phase in
                        switch phase {
                        case .success(let image):
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        case .failure:
                            Rectangle().fill(Color.border)
                        case .empty:
                            Rectangle()
                                .fill(Color.border)
                                .overlay(ProgressView())
                        @unknown default:
                            Rectangle().fill(Color.border)
                        }
                    }
                    .frame(maxWidth: 250, maxHeight: 250)
                    .cornerRadius(CornerRadius.md)
                } else if message.messageType == .system {
                    Text(message.content ?? "")
                        .nFootnote()
                        .foregroundColor(.textTertiary)
                        .italic()
                        .padding(.horizontal, Spacing.md)
                        .padding(.vertical, Spacing.sm)
                        .background(Color.surfaceHover)
                        .cornerRadius(CornerRadius.md)
                } else {
                    Text(message.content ?? "")
                        .nBody()
                        .foregroundColor(isFromCurrentUser ? .textInverse : .textPrimary)
                        .padding(.horizontal, Spacing.md)
                        .padding(.vertical, Spacing.sm)
                        .background(isFromCurrentUser ? Color.primary : Color.surface)
                        .cornerRadius(CornerRadius.md)
                }
                
                Text(message.createdAt.timeAgo())
                    .nCaption2()
                    .foregroundColor(.textTertiary)
            }
            .frame(maxWidth: 300, alignment: isFromCurrentUser ? .trailing : .leading)
            
            if !isFromCurrentUser {
                Spacer(minLength: 50)
            }
        }
        .padding(.horizontal, Spacing.sm)
    }
}

struct MessageInputBar: View {
    @Binding var text: String
    let isSending: Bool
    let onSend: () -> Void
    let onAttach: () -> Void
    @FocusState private var isFocused: Bool
    
    var body: some View {
        VStack(spacing: 0) {
            Divider()
            
            HStack(spacing: Spacing.sm) {
                Button(action: onAttach) {
                    Image.system(AppIcon.plus, size: IconSize.lg)
                        .foregroundColor(.primary)
                        .frame(width: 44, height: 44)
                }
                
                TextField("Message...", text: $text, axis: .vertical)
                    .textFieldStyle(StandardTextFieldStyle())
                    .focused($isFocused)
                    .lineLimit(1...5)
                    .onSubmit(onSend)
                
                Button(action: onSend) {
                    if isSending {
                        ProgressView()
                            .scaleEffect(0.8)
                    } else {
                        Image.system(AppIcon.chevronRight, size: IconSize.lg)
                            .foregroundColor(.textInverse)
                            .frame(width: 40, height: 40)
                            .background(Color.primary)
                            .clipShape(Circle())
                    }
                }
                .disabled(text.trimmingCharacters(in: .whitespaces).isEmpty || isSending)
            }
            .padding(.horizontal, Spacing.md)
            .padding(.vertical, Spacing.sm)
            .background(Color.surface)
        }
    }
}