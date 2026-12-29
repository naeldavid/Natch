import type { Request, Response, NextFunction } from 'express';
import { config } from '../config/index.js';
import { logger } from '../shared/logger.js';
import type { AppError } from '../shared/errors.js';
import {
  isAppError,
  isOperationalError,
  ValidationError,
  InternalError,
} from '../shared/errors.js';
import { ZodError } from 'zod';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const requestId = req.headers['x-request-id'] as string || 'unknown';
  const childLogger = logger.child({ requestId, path: req.path, method: req.method });

  if (err instanceof ZodError) {
    const validationError = new ValidationError('Request validation failed', {
      errors: err.errors.map(e => ({
        field: e.path.join('.'),
        message: e.message,
        code: e.code,
      })),
    });
    return sendError(res, validationError, childLogger);
  }

  if (isAppError(err)) {
    return sendError(res, err, childLogger);
  }

  // Unknown error
  const internalError = new InternalError('An unexpected error occurred', {
    originalError: config.isDevelopment ? err.message : undefined,
  });
  childLogger.error({ err: err.stack }, 'Unhandled error');
  return sendError(res, internalError, childLogger);
}

function sendError(res: Response, error: AppError, childLogger: typeof logger) {
  const statusCode = error.statusCode;
  
  if (isOperationalError(error)) {
    childLogger.warn({ code: error.code, message: error.message }, 'Operational error');
  } else {
    childLogger.error({ code: error.code, message: error.message }, 'Programming error');
  }

  res.status(statusCode).json({
    error: {
      code: error.code,
      message: error.message,
      details: error.details,
    },
  });
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.path} not found`,
    },
  });
}

export function asyncHandler<
  TReq extends Request = Request
>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: TReq, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}