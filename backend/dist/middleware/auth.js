import { createSupabaseClient } from '../shared/supabase.js';
import { AuthenticationError, AuthorizationError } from '../shared/errors.js';
import { logger } from '../shared/logger.js';
import { asyncHandler } from './errorHandler.js';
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
export function authRoute(handler) {
    return [
        authenticate,
        asyncHandler(handler),
    ];
}
export function providerRoute(handler) {
    return [
        authenticate,
        authorize('provider'),
        asyncHandler(handler),
    ];
}
export function customerRoute(handler) {
    return [
        authenticate,
        authorize('customer'),
        asyncHandler(handler),
    ];
}
export function adminRoute(handler) {
    return [
        authenticate,
        authorize('admin'),
        asyncHandler(handler),
    ];
}
export async function authenticate(req, res, next) {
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
    }
    catch (error) {
        if (error instanceof AuthenticationError)
            throw error;
        logger.error({ err: error }, 'Authentication error');
        throw new AuthenticationError('Authentication failed');
    }
}
export function authorize(...allowedRoles) {
    return (req, _res, next) => {
        if (!req.user) {
            throw new AuthenticationError('Authentication required');
        }
        if (!allowedRoles.includes(req.user.role)) {
            throw new AuthorizationError(`Access denied. Required roles: ${allowedRoles.join(', ')}`);
        }
        next();
    };
}
export function optionalAuth(req, _res, next) {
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
        }
        else {
            next();
        }
    }).catch(() => next());
}
//# sourceMappingURL=auth.js.map