import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@supabase/supabase-js';
import { config } from '../config/index.js';
import type { Database } from '../types/database.js';

export type AdminClient = SupabaseClient<Database>;

let supabaseAdmin: AdminClient | null = null;

/**
 * Service-role client. Bypasses RLS — MUST only be used inside backend
 * business logic after authorization checks. Never expose to clients.
 */
export function getSupabaseAdmin(): AdminClient {
  if (!supabaseAdmin) {
    supabaseAdmin = createClient<Database>(config.supabase.url, config.supabase.serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return supabaseAdmin;
}

/**
 * User-scoped client carrying the caller's access token, so RLS applies to
 * every query. Used for read paths where RLS alone enforces the boundary.
 */
export function createUserClient(accessToken: string): SupabaseClient<Database> {
  return createClient<Database>(config.supabase.url, config.supabase.anonKey, {
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}