import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth.js';
export declare function auditLog(action: string, entityType: string): (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>;
//# sourceMappingURL=auditLog.d.ts.map