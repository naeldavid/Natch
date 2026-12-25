import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors.js';

export interface NotificationItem {
  id: string;
  userId: string;
  type: string;
  titleFr: string;
  bodyFr?: string | null;
  data?: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
  readAt?: string | null;
}

export async function getNotifications(
  userId: string,
  accessToken: string,
  input: {
    page: number;
    limit: number;
    unreadOnly?: boolean;
  }
): Promise<{ notifications: NotificationItem[]; total: number; page: number; limit: number }> {
  const supabase = createSupabaseClient(accessToken);

  let query = supabase
    .from('notifications')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (input.unreadOnly) {
    query = query.eq('is_read', false);
  }

  const from = (input.page - 1) * input.limit;
  const to = from + input.limit - 1;
  query = query.range(from, to);

  const { data: notifications, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get notifications');
    throw new ValidationError('Failed to get notifications');
  }

  return {
    notifications: (notifications || []).map(n => ({
      id: n.id,
      userId: n.user_id,
      type: n.type,
      titleFr: n.title_fr,
      bodyFr: n.body_fr,
      data: n.data,
      isRead: n.is_read,
      createdAt: n.created_at,
      readAt: n.read_at,
    })),
    total: count ?? 0,
    page: input.page,
    limit: input.limit,
  };
}

export async function markNotificationAsRead(
  userId: string,
  notificationId: string,
  accessToken: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  // Verify ownership
  const { data: existing } = await supabase
    .from('notifications')
    .select('id')
    .eq('id', notificationId)
    .eq('user_id', userId)
    .single();

  if (!existing) {
    throw new NotFoundError('Notification');
  }

  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId);

  if (error) {
    logger.error({ err: error }, 'Failed to mark notification as read');
    throw new ValidationError('Failed to mark notification as read');
  }
}

export async function markAllNotificationsAsRead(
  userId: string,
  accessToken: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) {
    logger.error({ err: error }, 'Failed to mark all notifications as read');
    throw new ValidationError('Failed to mark all notifications as read');
  }
}

export async function getUnreadCount(
  userId: string,
  accessToken: string
): Promise<{ count: number }> {
  const supabase = createSupabaseClient(accessToken);

  const { count, error } = await supabase
    .from('notifications')
    .select('*', { head: true, count: 'exact' })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) {
    logger.error({ err: error }, 'Failed to get unread notification count');
    throw new ValidationError('Failed to get unread notification count');
  }

  return { count: count ?? 0 };
}

export async function createNotification(
  userId: string,
  input: {
    type: string;
    titleFr: string;
    bodyFr?: string;
    data?: Record<string, unknown>;
  }
): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { error } = await supabase
    .from('notifications')
    .insert({
      user_id: userId,
      type: input.type,
      title_fr: input.titleFr,
      body_fr: input.bodyFr,
      data: input.data,
      is_read: false,
    });

  if (error) {
    logger.error({ err: error }, 'Failed to create notification');
    throw new ValidationError('Failed to create notification');
  }
}
