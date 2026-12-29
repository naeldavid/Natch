/**
 * Administrative audit trail.
 *
 * Every privileged mutation (commission changes, verification decisions,
 * moderation, suspensions, manual financial confirmations) writes an
 * immutable row to admin_audit_logs. The table has a DB trigger blocking
 * UPDATE/DELETE.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import { logger } from '../../shared/logger.js';
import type { Json } from '../../types/database.js';

type AdminClient = SupabaseClient<Database>;

export interface AuditEntry {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  beforeValues?: Json;
  afterValues?: Json;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function writeAuditLog(
  supabase: AdminClient,
  entry: AuditEntry,
): Promise<void> {
  const { error } = await supabase.from('admin_audit_logs').insert({
    actor_id: entry.actorId,
    actor_role: entry.actorRole,
    action: entry.action,
    resource_type: entry.resourceType,
    resource_id: entry.resourceId ?? null,
    before_values: entry.beforeValues ?? null,
    after_values: entry.afterValues ?? null,
    ip_address: entry.ipAddress ?? null,
    user_agent: entry.userAgent?.slice(0, 300) ?? null,
  });

  if (error) {
    // Auditing must never silently vanish, but must not break the request
    // either: log loudly. (RLS/table issues would be a deployment defect.)
    logger.error({ err: error, action: entry.action }, 'FAILED TO WRITE AUDIT LOG');
  }
}

export async function listAuditLogs(
  supabase: AdminClient,
  params: { cursor?: string; limit?: number; action?: string } = {},
) {
  const limit = Math.min(params.limit ?? 50, 200);

  let query = supabase
    .from('admin_audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.action) {
    query = query.eq('action', params.action);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error('Failed to list audit logs');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items,
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}