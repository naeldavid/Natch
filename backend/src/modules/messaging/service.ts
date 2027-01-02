/**
 * Messaging module — customer ↔ provider conversations.
 *
 * Access control: only the two participants of a conversation can read or
 * write it. Conversations are created between a customer and the provider
 * of a booking (or any two users, with canonical participant ordering so a
 * pair has exactly one conversation).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import {
  AuthorizationError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { createNotification } from '../notifications/service.js';

type AdminClient = SupabaseClient<Database>;

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

export async function listConversations(
  supabase: AdminClient,
  userId: string,
) {
  const { data, error } = await supabase
    .from('conversations')
    .select(
      `id, booking_id, last_message_at, created_at,
       participant_low, participant_high,
       reads:conversation_reads ( user_id, last_read_at )`,
    )
    .or(`participant_low.eq.${userId},participant_high.eq.${userId}`)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false });

  if (error) {
    throw new ValidationError('Failed to list conversations');
  }

  const conversations = data ?? [];

  // Fetch the last message and unread count deterministically per
  // conversation instead of relying on an unordered, unbounded embed.
  return Promise.all(
    conversations.map(async (c) => {
      const reads = Array.isArray(c.reads) ? c.reads : [];
      const myRead = reads.find((r) => r.user_id === userId);
      const lastReadAt = myRead?.last_read_at;

      const { data: lastRows } = await supabase
        .from('messages')
        .select('content, message_type, created_at, sender_id')
        .eq('conversation_id', c.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1);
      const lastMessage = Array.isArray(lastRows) && lastRows.length > 0 ? lastRows[0] : null;

      let unreadQuery = supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', c.id)
        .is('deleted_at', null)
        .neq('sender_id', userId);
      if (lastReadAt) {
        unreadQuery = unreadQuery.gt('created_at', lastReadAt);
      }
      const { count: unreadCount } = await unreadQuery;

      const otherId =
        c.participant_low === userId ? c.participant_high : c.participant_low;

      return {
        id: c.id,
        bookingId: c.booking_id,
        otherParticipantId: otherId,
        lastMessageAt: c.last_message_at,
        lastMessage: lastMessage
          ? {
              content: lastMessage.content,
              messageType: lastMessage.message_type,
              createdAt: lastMessage.created_at,
              senderId: lastMessage.sender_id,
            }
          : null,
        unreadCount: unreadCount ?? 0,
        createdAt: c.created_at,
      };
    }),
  );
}

export async function getOrCreateConversation(
  supabase: AdminClient,
  userId: string,
  params: { otherUserId: string; bookingId?: string },
) {
  if (params.otherUserId === userId) {
    throw new ValidationError('Conversation invalide');
  }

  // Verify the other user exists.
  const { data: otherUser } = await supabase
    .from('users')
    .select('id')
    .eq('id', params.otherUserId)
    .maybeSingle();

  if (!otherUser) {
    throw new NotFoundError('User', params.otherUserId);
  }

  // A booking context may only be attached when both participants belong to
  // that booking (customer and the provider's user account).
  if (params.bookingId) {
    const { data: booking } = await supabase
      .from('bookings')
      .select('id, customer_id, provider_id, provider_profile:provider_profiles!bookings_provider_id_fkey ( user_id )')
      .eq('id', params.bookingId)
      .maybeSingle();

    if (!booking) {
      throw new NotFoundError('Booking', params.bookingId);
    }
    const providerProfile = Array.isArray(booking.provider_profile)
      ? booking.provider_profile[0]
      : booking.provider_profile;
    const providerUserId = (providerProfile as { user_id?: string } | null)?.user_id ?? null;
    const participants = new Set(
      [booking.customer_id, providerUserId].filter((id): id is string => Boolean(id)),
    );
    if (!participants.has(userId) || !participants.has(params.otherUserId)) {
      throw new AuthorizationError('Réservation non liée à ces participants');
    }
  }

  const [low, high] = canonicalPair(userId, params.otherUserId);

  const { data: existing } = await supabase
    .from('conversations')
    .select('id, booking_id')
    .eq('participant_low', low)
    .eq('participant_high', high)
    .maybeSingle();

  if (existing) {
    if (params.bookingId && !existing.booking_id) {
      await supabase
        .from('conversations')
        .update({ booking_id: params.bookingId })
        .eq('id', existing.id)
        .is('booking_id', null);
    }
    return { id: existing.id, created: false };
  }

  const { data: conversation, error } = await supabase
    .from('conversations')
    .insert({
      participant_low: low,
      participant_high: high,
      booking_id: params.bookingId ?? null,
    })
    .select('id')
    .single();

  if (error || !conversation) {
    // Race: another request created it concurrently.
    const { data: retry } = await supabase
      .from('conversations')
      .select('id, booking_id')
      .eq('participant_low', low)
      .eq('participant_high', high)
      .maybeSingle();
    if (retry) {
      if (params.bookingId && !retry.booking_id) {
        await supabase
          .from('conversations')
          .update({ booking_id: params.bookingId })
          .eq('id', retry.id)
          .is('booking_id', null);
      }
      return { id: retry.id, created: false };
    }
    throw new ValidationError('Échec de la création de la conversation');
  }

  return { id: conversation.id, created: true };
}

async function assertParticipant(
  supabase: AdminClient,
  conversationId: string,
  userId: string,
): Promise<{ participant_low: string; participant_high: string; booking_id: string | null }> {
  const { data } = await supabase
    .from('conversations')
    .select('participant_low, participant_high, booking_id')
    .eq('id', conversationId)
    .maybeSingle();

  if (!data) {
    throw new NotFoundError('Conversation', conversationId);
  }
  if (data.participant_low !== userId && data.participant_high !== userId) {
    throw new AuthorizationError('Accès refusé à cette conversation');
  }
  return data;
}

export async function listMessages(
  supabase: AdminClient,
  userId: string,
  conversationId: string,
  params: { cursor?: string; limit?: number } = {},
) {
  await assertParticipant(supabase, conversationId, userId);

  const limit = Math.min(params.limit ?? 50, 100);
  let query = supabase
    .from('messages')
    .select('id, sender_id, content, message_type, attachment_url, is_read, read_at, created_at')
    .eq('conversation_id', conversationId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list messages');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.reverse(),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function sendMessage(
  supabase: AdminClient,
  userId: string,
  conversationId: string,
  params: {
    content?: string;
    messageType?: 'text' | 'image' | 'file';
    attachmentUrl?: string;
  },
) {
  const conversation = await assertParticipant(supabase, conversationId, userId);

  if (!params.content && !params.attachmentUrl) {
    throw new ValidationError('Message vide');
  }
  if (params.content && params.content.length > 4000) {
    throw new ValidationError('Message trop long');
  }

  const { data: message, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: userId,
      content: params.content ?? null,
      message_type: params.messageType ?? 'text',
      attachment_url: params.attachmentUrl ?? null,
    })
    .select('id, sender_id, content, message_type, attachment_url, is_read, created_at')
    .single();

  if (error || !message) {
    throw new ValidationError('Échec de l\'envoi du message');
  }

  // Notify the other participant.
  const otherId =
    conversation.participant_low === userId
      ? conversation.participant_high
      : conversation.participant_low;

  await createNotification(supabase, {
    userId: otherId,
    type: 'new_message',
    titleFr: 'Nouveau message',
    bodyFr: params.content ? params.content.slice(0, 100) : 'Pièce jointe',
    data: { conversation_id: conversationId, message_id: message.id },
  });

  return message;
}

export async function markConversationRead(
  supabase: AdminClient,
  userId: string,
  conversationId: string,
) {
  await assertParticipant(supabase, conversationId, userId);

  await supabase.from('conversation_reads').upsert(
    {
      conversation_id: conversationId,
      user_id: userId,
      last_read_at: new Date().toISOString(),
    },
    { onConflict: 'conversation_id,user_id' },
  );

  // Mark individual messages read (for sender read receipts).
  await supabase
    .from('messages')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .neq('sender_id', userId)
    .eq('is_read', false);
}

export async function getConversationParticipants(
  supabase: AdminClient,
  userId: string,
  conversationId: string,
) {
  const conversation = await assertParticipant(supabase, conversationId, userId);

  const otherId =
    conversation.participant_low === userId
      ? conversation.participant_high
      : conversation.participant_low;

  const { data } = await supabase
    .from('users')
    .select('id, user_profiles ( first_name, last_name, avatar_url )')
    .eq('id', otherId)
    .maybeSingle();

  if (!data) {
    return null;
  }

  const profile = Array.isArray(data.user_profiles)
    ? data.user_profiles[0]
    : data.user_profiles;

  return {
    id: data.id,
    firstName: profile?.first_name ?? null,
    lastName: profile?.last_name ?? null,
    avatarUrl: profile?.avatar_url ?? null,
  };
}