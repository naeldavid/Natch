import { createClient } from '@supabase/supabase-js';
import { config } from '../config/index.js';
let supabaseAdmin = null;
let supabaseAnon = null;
export function getSupabaseAdmin() {
    if (!supabaseAdmin) {
        supabaseAdmin = createClient(config.supabase.url, config.supabase.serviceRoleKey, {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
            db: {
                schema: 'public',
            },
        });
    }
    return supabaseAdmin;
}
export function getSupabaseAnon() {
    if (!supabaseAnon) {
        supabaseAnon = createClient(config.supabase.url, config.supabase.anonKey, {
            auth: {
                autoRefreshToken: true,
                persistSession: true,
            },
        });
    }
    return supabaseAnon;
}
export function createSupabaseClient(accessToken) {
    const client = createClient(config.supabase.url, config.supabase.anonKey, {
        global: {
            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
        },
        auth: {
            autoRefreshToken: !!accessToken,
            persistSession: !!accessToken,
        },
    });
    return client;
}
//# sourceMappingURL=supabase.js.map