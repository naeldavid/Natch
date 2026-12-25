import { Request, Response, NextFunction, RequestHandler } from 'express';
import { createSupabaseClient } from '../shared/supabase.js';
import { AuthenticationError, AuthorizationError } from '../shared/errors.js';
import { logger } from '../shared/logger.js';
import { asyncHandler } from './errorHandler.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: 'customer' | 'provider' | 'admin';
    emailVerified: boolean;
  };
  supabase: ReturnType<typeof createSupabaseClient>;
}

/**
 * Type-safe route wrapper factory.
 *
 * Express `Router` methods accept `RequestHandler | RequestHandler[]`.
 * A `RequestHandler` is `(req: Request, res: Response, next: NextFunction) => void | Promise<void>`.
 *
 * Our middleware (`authenticate`, `authorize`) expects `AuthenticatedRequest`, which extends `Request`
 * with `user` and `supabase` properties. Because Express types do not know about this augmentation,
 * we cast each middleware to `RequestHandler`. This is a single, safe cast: at runtime Express passes
 * a plain `Request`, and `authenticate` augments it with `user` and `supabase` before the handler runs,
 * so `req.user` and `req.supabase` are guaranteed to be present on the `AuthenticatedRequest` typed
 * parameter of the final handler.
 */
export function authRoute(
  handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler[] {
  return [
    (authenticate as unknown) as RequestHandler,
    (asyncHandler(handler) as unknown) as RequestHandler,
  ];
}

export function providerRoute(
  handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler[] {
  return [
    (authenticate as unknown) as RequestHandler,
    (authorize('provider') as unknown) as RequestHandler,
    (asyncHandler(handler) as unknown) as RequestHandler,
  ];
}

export function customerRoute(
  handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler[] {
  return [
    (authenticate as unknown) as RequestHandler,
    (authorize('customer') as unknown) as RequestHandler,
    (asyncHandler(handler) as unknown) as RequestHandler,
  ];
}

export function adminRoute(
  handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>
): RequestHandler[] {
  return [
    (authenticate as unknown) as RequestHandler,
    (authorize('admin') as unknown) as RequestHandler,
    (asyncHandler(handler) as unknown) as RequestHandler,
  ];
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader?.startsWith('Bearer ')) {
    throw new AuthenticationError('Missing or invalid authorization header');
  }

  const token = authHeader.slice(7);
  
  try {
    const supabase = createSupabaseClient(token);
    req.supabase = supabase;
    
    const { data: { user }, error } = await supabase.auth.getUser();
    
    if (error || !user) {
      throw new AuthenticationError('Invalid or expired token');
    }

    // Get user profile with role
    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('id, email, role, email_verified')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      throw new AuthenticationError('User profile not found');
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role,
      emailVerified: profile.email_verified,
    };

    next();
  } catch (error) {
    if (error instanceof AuthenticationError) throw error;
    logger.error({ err: error }, 'Authentication error');
    throw new AuthenticationError('Authentication failed');
  }
}

export function authorize(...allowedRoles: ('customer' | 'provider' | 'admin')[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      throw new AuthenticationError('Authentication required');
    }

    if (!allowedRoles.includes(req.user.role)) {
      throw new AuthorizationError(
        `Access denied. Required roles: ${allowedRoles.join(', ')}`
      );
    }

    next();
  };
}

export function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader?.startsWith('Bearer ')) {
    req.supabase = createSupabaseClient();
    return next();
  }

  const token = authHeader.slice(7);
  const supabase = createSupabaseClient(token);
  req.supabase = supabase;

  supabase.auth.getUser().then(({ data: { user } }) => {
    if (user) {
      supabase.from('users').select('id, email, role, email_verified').eq('id', user.id).single()
        .then(({ data: profile }) => {
          if (profile) {
            req.user = {
              id: profile.id,
              email: profile.email,
              role: profile.role,
              emailVerified: profile.email_verified,
            };
          }
          next();
        });
    } else {
      next();
    }
  }).catch(() => next());
}