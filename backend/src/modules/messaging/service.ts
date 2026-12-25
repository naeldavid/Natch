import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors.js';

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  messageType: string;
  attachmentUrl?: string | null;
  isRead: boolean;
  createdAt: string;
  sender?: {
    id: string;
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
  };
}

export interface ConversationItem {
  id: string;
  participant1Id: string;
  participant2Id: string;
  providerId?: string | null;
  customerId?: string | null;
  lastMessageAt?: string | null;
  createdAt: string;
  updatedAt: string;
  participants?: Array<{
    id: string;
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
    role: string;
  }>;
  lastMessage?: {
    content: string;
    createdAt: string;
    senderId: string;
  } | null;
  unreadCount: number;
}

export async function sendMessage(
  senderId: string,
  accessToken: string,
  input: {
    conversationId: string;
    content: string;
    messageType?: string;
    attachmentUrl?: string;
  }
): Promise<MessageItem> {
  const supabase = createSupabaseClient(accessToken);

  // Verify conversation exists and sender is a participant
  const { data: conversation, error: convError } = await supabase
    .from('conversations')
    .select('*')
    .eq('id', input.conversationId)
    .single();

  if (convError || !conversation) {
    throw new NotFoundError('Conversation');
  }

  if (
    conversation.participant1_id !== senderId &&
    conversation.participant2_id !== senderId
  ) {
    throw new AuthorizationError('You are not a participant in this conversation');
  }

  // Send message
  const { data: message, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: input.conversationId,
      sender_id: senderId,
      content: input.content,
      message_type: input.messageType ?? 'text',
      attachment_url: input.attachmentUrl,
      is_read: false,
    })
    .select()
    .single();

  if (error || !message) {
    logger.error({ err: error }, 'Failed to send message');
    throw new ValidationError('Failed to send message');
  }

  // Update conversation timestamp
  await supabase
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', input.conversationId);

  return {
    id: message.id,
    conversationId: message.conversation_id,
    senderId: message.sender_id,
    content: message.content,
    messageType: message.message_type,
    attachmentUrl: message.attachment_url,
    isRead: message.is_read,
    createdAt: message.created_at,
  };
}

export async function getMessages(
  userId: string,
  accessToken: string,
  input: {
    conversationId: string;
    page: number;
    limit: number;
  }
): Promise<{ messages: MessageItem[]; total: number; page: number; limit: number }> {
  const supabase = createSupabaseClient(accessToken);

  // Verify conversation exists and user is a participant
  const { data: conversation, error: convError } = await supabase
    .from('conversations')
    .select('*')
    .eq('id', input.conversationId)
    .single();

  if (convError || !conversation) {
    throw new NotFoundError('Conversation');
  }

  if (
    conversation.participant1_id !== userId &&
    conversation.participant2_id !== userId
  ) {
    throw new AuthorizationError('You are not a participant in this conversation');
  }

  // Mark messages as read
  await supabase
    .from('messages')
    .update({ is_read: true })
    .eq('conversation_id', input.conversationId)
    .neq('sender_id', userId)
    .eq('is_read', false);

  const from = (input.page - 1) * input.limit;
  const to = from + input.limit - 1;

  const { data: messages, error, count } = await supabase
    .from('messages')
    .select(`
      *,
      sender:users!messages_sender_id_fkey (
        id,
        user_profiles(first_name, last_name, avatar_url)
      )
    `, { count: 'exact' })
    .eq('conversation_id', input.conversationId)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) {
    logger.error({ err: error }, 'Failed to get messages');
    throw new ValidationError('Failed to get messages');
  }

  return {
    messages: (messages || [])
      .reverse()
      .map(m => ({
        id: m.id,
        conversationId: m.conversation_id,
        senderId: m.sender_id,
        content: m.content,
        messageType: m.message_type,
        attachmentUrl: m.attachment_url,
        isRead: m.is_read,
        createdAt: m.created_at,
        sender: m.sender ? {
          id: m.sender.id,
          firstName: m.sender.user_profiles?.[0]?.first_name,
          lastName: m.sender.user_profiles?.[0]?.last_name,
          avatarUrl: m.sender.user_profiles?.[0]?.avatar_url,
        } : undefined,
      })),
    total: count ?? 0,
    page: input.page,
    limit: input.limit,
  };
}

export async function getConversations(
  userId: string,
  accessToken: string
): Promise<ConversationItem[]> {
  const supabase = createSupabaseClient(accessToken);

  const { data: conversations, error } = await supabase
    .from('conversations')
    .select(`
      *,
      participant1:users!conversations_participant1_id_fkey (
        id,
        user_profiles(first_name, last_name, avatar_url),
        role
      ),
      participant2:users!conversations_participant2_id_fkey (
        id,
        user_profiles(first_name, last_name, avatar_url),
        role
      ),
      messages:messages (
        content,
        created_at,
        sender_id
      )
    `)
    .or(`participant1_id.eq.${userId},participant2_id.eq.${userId}`)
    .order('updated_at', { ascending: false });

  if (error) {
    logger.error({ err: error }, 'Failed to get conversations');
    throw new ValidationError('Failed to get conversations');
  }

  return (conversations || []).map(c => {
    const messages = c.messages || [];
    const lastMessage = messages.length > 0
      ? { content: messages[0].content, createdAt: messages[0].created_at, senderId: messages[0].sender_id }
      : null;

    const participants = [
      c.participant1 ? {
        id: c.participant1.id,
        firstName: c.participant1.user_profiles?.[0]?.first_name,
        lastName: c.participant1.user_profiles?.[0]?.last_name,
        avatarUrl: c.participant1.user_profiles?.[0]?.avatar_url,
        role: c.participant1.role,
      } : null,
      c.participant2 ? {
        id: c.participant2.id,
        firstName: c.participant2.user_profiles?.[0]?.first_name,
        lastName: c.participant2.user_profiles?.[0]?.last_name,
        avatarUrl: c.participant2.user_profiles?.[0]?.avatar_url,
        role: c.participant2.role,
      } : null,
    ].filter(Boolean);

    // Count unread messages
    const unreadCount = messages.filter((m: { sender_id: string; is_read: boolean }) => m.sender_id !== userId && !m.is_read).length;

    return {
      id: c.id,
      participant1Id: c.participant1_id,
      participant2Id: c.participant2_id,
      providerId: c.provider_id,
      customerId: c.customer_id,
      lastMessageAt: c.last_message_at,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      participants: participants as any,
      lastMessage,
      unreadCount,
    };
  });
}

export async function createConversation(
  userId: string,
  accessToken: string,
  input: {
    participantId: string;
    initialMessage: string;
  }
): Promise<{ conversationId: string; messageId: string }> {
  const supabase = createSupabaseClient(accessToken);

  // Check if conversation already exists
  const { data: existing } = await supabase
    .from('conversations')
    .select('id')
    .or(`and(participant1_id.eq.${userId},participant2_id.eq.${input.participantId}),and(participant1_id.eq.${input.participantId},participant2_id.eq.${userId})`)
    .single();

  if (existing) {
    return { conversationId: existing.id, messageId: '' };
  }

  // Determine roles
  const { data: me } = await supabase
    .from('users')
    .select('role')
    .eq('id', userId)
    .single();

  const { data: other } = await supabase
    .from('users')
    .select('role')
    .eq('id', input.participantId)
    .single();

  if (!me || !other) {
    throw new NotFoundError('User');
  }

  const participant1Id = me.role === 'customer' ? userId : input.participantId;
  const participant2Id = me.role === 'customer' ? input.participantId : userId;
  const customerId = me.role === 'customer' ? userId : input.participantId;
  const providerId = me.role === 'provider' ? userId : input.participantId;

  // Create conversation
  const { data: conversation, error: convError } = await supabase
    .from('conversations')
    .insert({
      participant1_id: participant1Id,
      participant2_id: participant2Id,
      customer_id: customerId,
      provider_id: providerId,
    })
    .select()
    .single();

  if (convError || !conversation) {
    logger.error({ err: convError }, 'Failed to create conversation');
    throw new ValidationError('Failed to create conversation');
  }

  // Send initial message
  const { data: message, error: msgError } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversation.id,
      sender_id: userId,
      content: input.initialMessage,
      message_type: 'text',
      is_read: false,
    })
    .select()
    .single();

  if (msgError || !message) {
    logger.error({ err: msgError }, 'Failed to send initial message');
    throw new ValidationError('Failed to send initial message');
  }

  return {
    conversationId: conversation.id,
    messageId: message.id,
  };
}

export async function markConversationAsRead(
  userId: string,
  conversationId: string,
  accessToken: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  await supabase
    .from('messages')
    .update({ is_read: true })
    .eq('conversation_id', conversationId)
    .neq('sender_id', userId)
    .eq('is_read', false);
}
