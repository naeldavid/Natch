import { Request, Response, NextFunction } from 'express';
export declare function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void;
export declare function notFoundHandler(req: Request, res: Response): void;
export declare function asyncHandler<TReq extends Request = Request>(fn: (req: TReq, res: Response, next: NextFunction) => Promise<void>): (req: TReq, res: Response, next: NextFunction) => void;
//# sourceMappingURL=errorHandler.d.ts.map