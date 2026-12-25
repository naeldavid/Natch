import { Request, Response, NextFunction } from 'express';
export declare function createRateLimiter(windowMs: number, maxRequests: number, keyPrefix: string): (req: Request, res: Response, next: NextFunction) => void;
export declare const authLimiter: (req: Request, res: Response, next: NextFunction) => void;
export declare const searchLimiter: (req: Request, res: Response, next: NextFunction) => void;
export declare const mutationLimiter: (req: Request, res: Response, next: NextFunction) => void;
export declare const webhookLimiter: (req: Request, res: Response, next: NextFunction) => void;
export declare const apiLimiter: (req: Request, res: Response, next: NextFunction) => void;
//# sourceMappingURL=rateLimiter.d.ts.map