import SwiftUI

struct MessagesView: View {
    @EnvironmentObject var container: ServiceContainer
    @EnvironmentObject var router: AppRouter
    @StateObject private var messagingService = ServiceContainer.shared.messagingService
    @State private var isLoading = false
    
    var body: some View {
        NavigationStack {
            ZStack {
                Color.background.ignoresSafeArea()
                
                if messagingService.isLoading && messagingService.conversations.isEmpty {
                    LoadingState()
                } else if messagingService.conversations.isEmpty {
                    EmptyState.noMessages()
                } else {
                    List {
                        ForEach(messagingService.conversations) { conversation in
                            ConversationRowView(
                                conversation: conversation,
                                onTap: {
                                    router.customerPath.append(AppRouter.CustomerDestination.conversation(conversation.id))
                                }
                            )
                            .listRowSeparator(.hidden)
                            .listRowInsets(EdgeInsets(
                                top: Spacing.sm,
                                leading: Spacing.screenPadding,
                                bottom: Spacing.sm,
                                trailing: Spacing.screenPadding
                            ))
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    // Archive or delete
                                } label: {
                                    Label("Supprimer", systemImage: AppIcon.delete)
                                }
                                
                                Button {
                                    // Mute
                                } label: {
                                    Label("Muet", systemImage: "bell.slash")
                                }
                                .tint(.orange)
                            }
                        }
                        .listStyle(.plain)
                        .background(Color.background)
                    }
                }
                .refreshable {
                    await messagingService.loadConversations()
                }
            }
            .navigationTitle("Messages")
            .navigationBarTitleDisplayMode(.large)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button(action: {}) {
                        Image.system(AppIcon.plus, size: IconSize.md)
                    }
                }
            }
        }
        .task {
            await messagingService.loadConversations()
        }
    }
}

struct ConversationRowView: View {
    let conversation: Conversation
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            HStack(spacing: Spacing.md) {
                // Avatar
                if let otherParticipant = conversation.participants?.first(where: { $0.user?.id != ServiceContainer.shared.authService.currentUser?.id }) {
                    AsyncImage(url: otherParticipant.user?.profile?.avatarURL) { phase in
                        if case .success(let image) = phase {
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fill)
                        } else {
                            Circle().fill(Color.border)
                        }
                    }
                    .frame(width: 56, height: 56)
                    .clipShape(Circle())
                    .overlay {
                        if conversation.unreadCount > 0 {
                            Circle()
                                .fill(Color.primary)
                                .frame(width: 18, height: 18)
                                .overlay(
                                    Text("\(conversation.unreadCount)")
                                        .font(.system(size: 10, weight: .bold))
                                        .foregroundColor(.white)
                                )
                                .offset(x: 20, y: -20)
                        }
                    }
                } else {
                    Circle()
                        .fill(Color.border)
                        .frame(width: 56, height: 56)
                }
                
                // Content
                VStack(alignment: .leading, spacing: Spacing.xs) {
                    HStack {
                        Text(conversation.participants?.first(where: { $0.user?.id != ServiceContainer.shared.authService.currentUser?.id })?.user?.profile?.fullName ?? "Conversation")
                            .nSubheadline()
                            .fontWeight(.semibold)
                            .foregroundColor(.textPrimary)
                            .lineLimit(1)
                        
                        Spacer()
                        
                        if let lastMessage = conversation.lastMessage {
                            Text(lastMessage.createdAt.timeAgo())
                                .nCaption2()
                                .foregroundColor(.textTertiary)
                        }
                    }
                    
                    HStack {
                        if let lastMessage = conversation.lastMessage {
                            if lastMessage.isSystem {
                                Text(lastMessage.content ?? "Mise à jour de réservation")
                                    .nFootnote()
                                    .foregroundColor(.textTertiary)
                                    .italic()
                            } else {
                                Text(lastMessage.content ?? "")
                                    .nFootnote()
                                    .foregroundColor(.textSecondary)
                                    .lineLimit(1)
                            }
                        }
                        
                        Spacer()
                        
                        if conversation.unreadCount > 0 {
                            Text("\(conversation.unreadCount)")
                                .nCaption2()
                                .fontWeight(.bold)
                                .foregroundColor(.textInverse)
                                .frame(minWidth: 18, minHeight: 18)
                                .background(Color.primary)
                                .clipShape(Circle())
                        }
                    }
                }
                
                Image.system(AppIcon.chevronRight, size: IconSize.sm)
                    .foregroundColor(.textTertiary)
            }
            .padding(.vertical, Spacing.sm)
        }
        .buttonStyle(PlainButtonStyle())
    }
}