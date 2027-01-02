import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { createUserClient } from '../shared/supabase.js';
import { AuthenticationError, AuthorizationError } from '../shared/errors.js';
import { setRequestUserId } from '../shared/requestContext.js';
import { asyncHandler } from './errorHandler.js';

export type UserRole = 'customer' | 'provider' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Authentication middleware: verifies the bearer token against Supabase Auth
 * and loads the user's public profile (role, verification state).
 * Wrapped in asyncHandler so failures reach the centralized error handler.
 */
export const requireAuth: RequestHandler = asyncHandler(
  async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      throw new AuthenticationError('Missing or invalid authorization header');
    }

    const token = authHeader.slice(7);
    const supabase = createUserClient(token);

    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      throw new AuthenticationError('Invalid or expired token');
    }

    const { data: profile } = await supabase
      .from('users')
      .select('id, email, role, email_verified, is_active, deleted_at')
      .eq('id', user.id)
      .maybeSingle();

    if (!profile) {
      throw new AuthenticationError('User profile not found');
    }
    if (!profile.is_active || profile.deleted_at) {
      throw new AuthorizationError('Ce compte est désactivé');
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role as UserRole,
      emailVerified: profile.email_verified,
    };
    setRequestUserId(profile.id);

    next();
  },
);

/** Role gate. Must run AFTER requireAuth. */
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AuthenticationError());
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AuthorizationError(
          `Accès refusé. Rôles requis : ${roles.join(', ')}`,
        ),
      );
    }
    next();
  };
}

/** Convenience: authenticated + single role. */
export function requireRoleOne(role: UserRole): RequestHandler[] {
  return [requireAuth, requireRole(role)];
}