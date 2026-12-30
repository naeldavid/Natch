import SwiftUI

@MainActor
final class MessagesListViewModel: ObservableObject {
    @Published var conversations: [Conversation] = []
    @Published var participants: [String: ConversationParticipant] = [:]
    @Published var isLoading = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    private let container: ServiceContainer

    init(container: ServiceContainer = .shared) {
        self.container = container
    }

    func load() async {
        isLoading = conversations.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            conversations = try await container.messaging.conversations()
            // Resolve participant names concurrently, best effort.
            await withTaskGroup(of: (String, ConversationParticipant?).self) { group in
                for conversation in conversations {
                    group.addTask {
                        let participant = try? await self.container.messaging.participant(conversation.otherParticipantId)
                        return (conversation.otherParticipantId, participant)
                    }
                }
                for await (id, participant) in group {
                    if let participant {
                        participants[id] = participant
                    }
                }
            }
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func participant(for conversation: Conversation) -> ConversationParticipant? {
        participants[conversation.otherParticipantId]
    }

    func displayName(for conversation: Conversation) -> String {
        participant(for: conversation)?.displayName ?? "Conversation"
    }

    var totalUnread: Int {
        conversations.reduce(0) { $0 + $1.unreadCount }
    }
}

struct MessagesListView: View {
    @EnvironmentObject private var router: AppRouter
    @StateObject private var viewModel = MessagesListViewModel()

    var body: some View {
        Group {
            if viewModel.isLoading, viewModel.conversations.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.conversations.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else if viewModel.conversations.isEmpty {
                EmptyState(
                    title: "Aucune conversation",
                    description: "Vos échanges avec les prestataires apparaîtront ici.",
                    systemImage: "message"
                )
            } else {
                list
            }
        }
        .navigationTitle("Messages")
        .background(Color.background.ignoresSafeArea())
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
        .refreshable { await viewModel.load() }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(viewModel.conversations) { conversation in
                    ConversationRow(
                        conversation: conversation,
                        displayName: viewModel.displayName(for: conversation),
                        avatarURL: viewModel.participant(for: conversation)?.avatarURL
                    )
                    .onTapGesture {
                        router.push(.conversation(conversation.id), on: .messages)
                    }
                    Divider()
                        .padding(.leading, Spacing.screenPadding + 52)
                }
            }
            .background(Color.surface)
            .nClip(CornerRadius.md)
            .nElevation1()
            .padding(.horizontal, Spacing.screenPadding)
            .padding(.vertical, Spacing.md)
        }
    }
}

struct ConversationRow: View {
    let conversation: Conversation
    let displayName: String
    var avatarURL: URL?

    var body: some View {
        HStack(spacing: Spacing.md) {
            NatchAvatar(
                imageURL: avatarURL,
                initials: String(displayName.prefix(2)).uppercased(),
                size: 44
            )

            VStack(alignment: .leading, spacing: 2) {
                HStack {
                    Text(displayName)
                        .nSubheadline
                        .fontWeight(.semibold)
                        .foregroundColor(.textPrimary)
                        .lineLimit(1)
                    Spacer()
                    if let lastMessageAt = conversation.lastMessageAt {
                        Text(lastMessageAt.nRelativeString)
                            .nCaption2
                            .foregroundColor(.textTertiary)
                    }
                }
                HStack(spacing: 4) {
                    Text(previewText)
                        .nFootnote
                        .foregroundColor(.textSecondary)
                        .lineLimit(1)
                    Spacer()
                    if conversation.unreadCount > 0 {
                        Text("\(conversation.unreadCount)")
                            .nCaption2
                            .fontWeight(.bold)
                            .foregroundColor(.textInverse)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(Color.brand)
                            .clipShape(Capsule())
                    }
                }
            }
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.vertical, Spacing.sm)
        .accessibilityElement(children: .combine)
    }

    private var previewText: String {
        guard let last = conversation.lastMessage else { return "Nouvelle conversation" }
        switch last.messageType {
        case .text: return last.content ?? ""
        case .image: return "📷 Photo"
        case .file: return "📎 Fichier"
        case .system: return last.content ?? ""
        }
    }
}

// MARK: - Conversation (chat)

@MainActor
final class ConversationViewModel: ObservableObject {
    @Published var messages: [Message] = []
    @Published var participant: ConversationParticipant?
    @Published var draft = ""
    @Published var isLoading = false
    @Published var isSending = false
    @Published var error: APIError?
    @Published var hasLoaded = false

    let conversationId: String
    private let container: ServiceContainer

    init(conversationId: String, container: ServiceContainer = .shared) {
        self.conversationId = conversationId
        self.container = container
    }

    func load() async {
        isLoading = messages.isEmpty
        error = nil
        defer {
            isLoading = false
            hasLoaded = true
        }
        do {
            async let page = container.messaging.messages(conversationId)
            async let other = container.messaging.participant(conversationId)
            messages = try await page.data.reversed()
            participant = try? await other
            try? await container.messaging.markRead(conversationId)
        } catch {
            self.error = error as? APIError ?? .network(error)
        }
    }

    func send() async {
        let content = draft.nTrimmed
        guard !content.isEmpty, !isSending else { return }
        isSending = true
        defer { isSending = false }
        do {
            let message = try await container.messaging.send(
                conversationId,
                SendMessageInput(content: content, messageType: .text, attachmentUrl: nil)
            )
            messages.append(message)
            draft = ""
        } catch {
            // Surface send failures inline; draft is kept.
            self.error = error as? APIError ?? .network(error)
        }
    }
}

struct ConversationView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var viewModel: ConversationViewModel
    @FocusState private var isInputFocused: Bool
    private let currentUserId: String?

    init(conversationId: String, container: ServiceContainer = .shared) {
        self._viewModel = StateObject(wrappedValue: ConversationViewModel(conversationId: conversationId, container: container))
        self.currentUserId = container.currentUser?.id
    }

    var body: some View {
        VStack(spacing: 0) {
            if viewModel.isLoading, viewModel.messages.isEmpty {
                LoadingState()
            } else if let error = viewModel.error, viewModel.messages.isEmpty {
                ErrorState(error: error) { Task { await viewModel.load() } }
            } else {
                messagesList
            }
            inputBar
        }
        .background(Color.background.ignoresSafeArea())
        .navigationTitle(viewModel.participant?.displayName ?? "Conversation")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            if !viewModel.hasLoaded {
                await viewModel.load()
            }
        }
    }

    private var messagesList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: Spacing.sm) {
                    ForEach(viewModel.messages) { message in
                        MessageBubble(message: message, isMine: message.senderId == currentUserId)
                            .id(message.id)
                    }
                    if let error = viewModel.error {
                        Text(error.errorDescription ?? "Erreur")
                            .nCaption1
                            .foregroundColor(.error)
                    }
                }
                .padding(Spacing.screenPadding)
            }
            .onChange(of: viewModel.messages.count) { _, _ in
                if let last = viewModel.messages.last {
                    proxy.scrollTo(last.id, anchor: .bottom)
                }
            }
            .onAppear {
                if let last = viewModel.messages.last {
                    proxy.scrollTo(last.id, anchor: .bottom)
                }
            }
        }
    }

    private var inputBar: some View {
        HStack(spacing: Spacing.sm) {
            TextField("Votre message…", text: $viewModel.draft, axis: .vertical)
                .lineLimit(1...5)
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(Color.surface)
                .nClip(CornerRadius.lg)
                .overlay(RoundedRectangle(cornerRadius: CornerRadius.lg).stroke(Color.border, lineWidth: 1))
                .focused($isInputFocused)

            Button {
                Task { await viewModel.send() }
            } label: {
                Image.nSymbol("arrow.up.circle.fill", size: 30)
                    .foregroundColor(viewModel.draft.nIsBlank ? .textTertiary : .brand)
            }
            .disabled(viewModel.draft.nIsBlank || viewModel.isSending)
            .accessibilityLabel("Envoyer")
        }
        .padding(.horizontal, Spacing.screenPadding)
        .padding(.vertical, Spacing.sm)
        .background(Color.background)
    }
}

struct MessageBubble: View {
    let message: Message
    let isMine: Bool

    var body: some View {
        HStack {
            if isMine { Spacer(minLength: 60) }
            VStack(alignment: isMine ? .trailing : .leading, spacing: 2) {
                Group {
                    if message.messageType == .image, let url = message.attachmentURL {
                        AsyncImage(url: url) { phase in
                            if let image = phase.image {
                                image
                                    .resizable()
                                    .scaledToFill()
                                    .frame(maxWidth: 220, maxHeight: 220)
                                    .clipped()
                            } else {
                                Rectangle()
                                    .fill(Color.surfaceHover)
                                    .frame(width: 220, height: 160)
                            }
                        }
                        .clipShape(RoundedRectangle(cornerRadius: CornerRadius.md))
                    } else {
                        Text(message.content ?? "")
                            .nBody
                    }
                }
                .padding(.horizontal, Spacing.md)
                .padding(.vertical, Spacing.sm)
                .background(isMine ? Color.brand : Color.surface)
                .foregroundColor(isMine ? .textInverse : .textPrimary)
                .nClip(CornerRadius.lg)

                Text(message.createdAt.nTimeString)
                    .nCaption2
                    .foregroundColor(.textTertiary)
            }
            if !isMine { Spacer(minLength: 60) }
        }
        .accessibilityElement(children: .combine)
    }
}