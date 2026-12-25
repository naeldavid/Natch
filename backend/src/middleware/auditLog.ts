import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.js';
import { getSupabaseAdmin } from '../shared/supabase.js';
import { logger } from '../shared/logger.js';

export function auditLog(action: string, entityType: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const originalSend = res.send;
    let responseBody: any;

    res.send = function (body?: any) {
      responseBody = body;
      return originalSend.call(this, body);
    };

    res.on('finish', async () => {
      try {
        if (res.statusCode >= 400) return; // Only log successful operations

        const supabase = getSupabaseAdmin();
        const user = req.user;
        
        await supabase.from('audit_logs').insert({
          actor_id: user?.id || null,
          actor_role: user?.role || 'anonymous',
          action,
          entity_type: entityType,
          entity_id: req.params.id || req.body?.id || null,
          new_values: req.method !== 'GET' ? req.body : null,
          ip_address: req.ip,
          user_agent: req.headers['user-agent'],
        });
      } catch (error) {
        logger.error({ err: error, action, entityType }, 'Failed to write audit log');
      }
    });

    next();
  };
}