/**
 * Notifications service.
 *
 * In-app notifications are always written to the `notifications` table
 * (delivered via the REST API and Supabase Realtime).
 *
 * Push notifications (APNs): the integration point exists (push_tokens
 * table + this service) but actual APNs delivery requires Apple merchant
 * credentials which are NOT available in this environment. When unconfigured,
 * push delivery is skipped and logged — in-app notifications are unaffected.
 * No push is ever claimed as delivered when it was not.
 */

import fs from 'node:fs';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import { logger } from '../../shared/logger.js';
import { config } from '../../config/index.js';
import { NotFoundError, ValidationError, AuthorizationError, ConflictError } from '../../shared/errors.js';
import type { Json } from '../../types/database.js';
import { pushNotificationsTotal } from '../../shared/metrics.js';
import {
  ApnsClient,
  parseApnsPrivateKey,
  type ApnsCredentials,
  type ApnsSendOutcome,
} from './apns.js';

type AdminClient = SupabaseClient<Database>;

export const NOTIFICATION_TYPES = [
  'booking_requested',
  'booking_accepted',
  'booking_rejected',
  'booking_confirmed',
  'booking_cancelled',
  'booking_completed',
  'payment_succeeded',
  'payment_failed',
  'refund_initiated',
  'refund_succeeded',
  'payout_initiated',
  'payout_settled',
  'payout_failed',
  'new_message',
  'review_received',
  'verification_update',
  'account',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  titleFr: string;
  bodyFr?: string;
  data?: Json;
}

export async function createNotification(
  supabase: AdminClient,
  input: CreateNotificationInput,
): Promise<void> {
  const { error } = await supabase.from('notifications').insert({
    user_id: input.userId,
    type: input.type,
    title_fr: input.titleFr,
    body_fr: input.bodyFr ?? null,
    data: input.data ?? {},
  });

  if (error) {
    // Notifications are best-effort: log but never fail the parent operation.
    logger.error({ err: error, type: input.type }, 'Failed to create notification');
    return;
  }

  void dispatchPush(supabase, input);
}

let apnsClient: ApnsClient | null | undefined;
let apnsSandboxWarningLogged = false;

/** Build APNs credentials from configuration. Returns null when unconfigured/invalid. */
export function loadApnsCredentials(): ApnsCredentials | null {
  const apns = config.apns;
  if (!apns.configured) return null;
  if (!apns.keyId || !apns.teamId || !apns.bundleId) return null;

  let pem: string | undefined;
  try {
    if (apns.authKeyP8) {
      pem = apns.authKeyP8.replace(/\\n/g, '\n');
    } else if (apns.authKeyPath) {
      pem = fs.readFileSync(apns.authKeyPath, 'utf8');
    }
    if (!pem) return null;
    parseApnsPrivateKey(pem);
  } catch (error) {
    logger.error(
      { errorName: error instanceof Error ? error.name : 'APNsKeyError' },
      'APNs credentials could not be loaded — push delivery disabled',
    );
    return null;
  }

  return {
    keyId: apns.keyId,
    teamId: apns.teamId,
    bundleId: apns.bundleId,
    privateKeyPem: pem,
    useSandbox: apns.useSandbox,
    timeoutMs: apns.requestTimeoutMs,
  };
}

export function getApnsClient(): ApnsClient | null {
  if (apnsClient !== undefined) return apnsClient;
  const credentials = loadApnsCredentials();
  if (!credentials) {
    apnsClient = null;
    return null;
  }
  if (config.isProduction && credentials.useSandbox && !apnsSandboxWarningLogged) {
    apnsSandboxWarningLogged = true;
    logger.warn('APNs sandbox host is enabled in production — set APNS_USE_SANDBOX=false for live devices');
  }
  apnsClient = new ApnsClient(credentials);
  return apnsClient;
}

/** Test hook. Pass undefined to reset lazy creation. */
export function setApnsClientForTests(client: ApnsClient | null | undefined): void {
  apnsClient = client;
}

export async function dispatchPush(
  supabase: AdminClient,
  input: CreateNotificationInput,
): Promise<void> {
  const client = getApnsClient();
  if (!client) {
    pushNotificationsTotal.inc({ result: 'skipped' });
    logger.debug(
      { type: input.type, user: input.userId },
      'APNs not configured — skipping push (in-app notification stored)',
    );
    return;
  }

  const { data: tokens, error } = await supabase
    .from('push_tokens')
    .select('id, token')
    .eq('user_id', input.userId);

  if (error) {
    logger.warn(
      { type: input.type, errorName: error.code ?? 'query_error' },
      'Failed to load push tokens',
    );
    return;
  }
  if (!tokens || tokens.length === 0) return;

  for (const row of tokens as Array<{ id: string; token: string }>) {
    let outcome: ApnsSendOutcome;
    try {
      outcome = await client.send({
        token: row.token,
        title: input.titleFr,
        body: input.bodyFr ?? '',
        type: input.type,
        data: input.data,
      });
    } catch (sendError) {
      pushNotificationsTotal.inc({ result: 'failed' });
      logger.warn(
        {
          userId: input.userId,
          type: input.type,
          errorName: sendError instanceof Error ? sendError.name : 'PushError',
        },
        'APNs send threw an unexpected error',
      );
      continue;
    }

    if (outcome.status === 'sent') {
      pushNotificationsTotal.inc({ result: 'sent' });
      logger.info(
        { userId: input.userId, type: input.type },
        'Push notification accepted by APNs',
      );
      continue;
    }

    if (outcome.status === 'invalid_token') {
      pushNotificationsTotal.inc({ result: 'invalid_token' });
      const { error: deleteError } = await supabase
        .from('push_tokens')
        .delete()
        .eq('id', row.id)
        .eq('user_id', input.userId);
      logger.warn(
        {
          userId: input.userId,
          type: input.type,
          reason: outcome.reason,
          deleteFailed: Boolean(deleteError),
        },
        'Invalid APNs device token removed',
      );
      continue;
    }

    pushNotificationsTotal.inc({ result: 'failed' });
    logger.warn(
      {
        userId: input.userId,
        type: input.type,
        reason: outcome.reason,
        statusCode: outcome.statusCode,
        attempts: outcome.attempts,
        retryable: outcome.retryable,
      },
      'APNs push delivery failed',
    );
  }
}

export interface NotificationListParams {
  cursor?: string;
  limit?: number;
  unreadOnly?: boolean;
}

export async function listNotifications(
  supabase: AdminClient,
  userId: string,
  params: NotificationListParams = {},
) {
  const limit = Math.min(params.limit ?? 20, 50);

  let query = supabase
    .from('notifications')
    .select('id, type, title_fr, body_fr, data, is_read, read_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.unreadOnly) {
    query = query.eq('is_read', false);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list notifications');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items,
    meta: {
      pagination: {
        cursor: hasMore ? items[items.length - 1]?.created_at ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getUnreadCount(supabase: AdminClient, userId: string): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) {
    throw new ValidationError('Failed to count notifications');
  }
  return count ?? 0;
}

export async function markNotificationRead(
  supabase: AdminClient,
  userId: string,
  notificationId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw new ValidationError('Failed to update notification');
  }
  if (!data) {
    throw new NotFoundError('Notification', notificationId);
  }
}

export async function markAllNotificationsRead(
  supabase: AdminClient,
  userId: string,
): Promise<number> {
  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false)
    .select('id');

  if (error) {
    throw new ValidationError('Failed to update notifications');
  }
  return data?.length ?? 0;
}

export async function registerPushToken(
  supabase: AdminClient,
  userId: string,
  token: string,
  platform: 'ios' | 'web' = 'ios',
): Promise<void> {
  const { data: existing } = await supabase
    .from('push_tokens')
    .select('id, user_id')
    .eq('token', token)
    .maybeSingle();

  if (existing) {
    // Never silently reassign a token that belongs to another account.
    if (existing.user_id !== userId) {
      throw new ConflictError('Ce jeton de notification appartient déjà à un autre compte');
    }
    const { error } = await supabase
      .from('push_tokens')
      .update({ platform, updated_at: new Date().toISOString() })
      .eq('id', existing.id);
    if (error) {
      throw new ValidationError('Failed to register push token');
    }
    return;
  }

  const { error } = await supabase.from('push_tokens').insert({
    user_id: userId,
    token,
    platform,
  });
  if (error) {
    if (error.code === '23505') {
      const { data: raced } = await supabase
        .from('push_tokens')
        .select('user_id')
        .eq('token', token)
        .maybeSingle();
      if (raced && raced.user_id !== userId) {
        throw new ConflictError('Ce jeton de notification appartient déjà à un autre compte');
      }
      return;
    }
    throw new ValidationError('Failed to register push token');
  }
}

export { AuthorizationError };