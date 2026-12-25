import { Request, Response, NextFunction, RequestHandler } from 'express';
import { createSupabaseClient } from '../shared/supabase.js';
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
export declare function authRoute(handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>): RequestHandler[];
export declare function providerRoute(handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>): RequestHandler[];
export declare function customerRoute(handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>): RequestHandler[];
export declare function adminRoute(handler: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>): RequestHandler[];
export declare function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void>;
export declare function authorize(...allowedRoles: ('customer' | 'provider' | 'admin')[]): (req: AuthenticatedRequest, _res: Response, next: NextFunction) => void;
export declare function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void;
//# sourceMappingURL=auth.d.ts.map