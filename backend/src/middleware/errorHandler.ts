import type { Request, Response, NextFunction } from 'express';
import { config } from '../config/index.js';
import { logger } from '../shared/logger.js';
import {
  isAppError,
  isOperationalError,
  ValidationError,
  InternalError,
  PayloadTooLargeError,
  AppError,
} from '../shared/errors.js';
import { ZodError } from 'zod';
import { getRequestContext } from '../shared/requestContext.js';
import { captureException } from '../shared/errorReporting.js';
import { sendAlertInBackground } from '../shared/alerting.js';
import { normalizeRouteLabel } from '../shared/metrics.js';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  const requestId = getRequestContext()?.requestId ?? (req.headers['x-request-id'] as string) ?? 'unknown';
  const childLogger = logger.child({ path: req.path, method: req.method });

  // Body-parser and transport-level errors must not be reported as 500s.
  const middlewareError = err as Error & { type?: string; status?: number };
  if (middlewareError.type === 'entity.too.large' || middlewareError.status === 413) {
    return sendError(res, new PayloadTooLargeError(), childLogger);
  }
  if (middlewareError.type === 'entity.parse.failed' || middlewareError.status === 400) {
    return sendError(
      res,
      new ValidationError('Malformed request body'),
      childLogger,
    );
  }
  if (
    middlewareError.type === 'encoding.unsupported' ||
    middlewareError.type === 'charset.unsupported' ||
    middlewareError.status === 415
  ) {
    const error = new AppError(
      'UNSUPPORTED_MEDIA_TYPE',
      'Unsupported request encoding',
      415,
    );
    return sendError(res, error, childLogger);
  }

  if (err instanceof ZodError) {
    const validationError = new ValidationError('Request validation failed', {
      errors: err.errors.map((e) => ({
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

  // Unknown error: capture full details in error reporting, but keep logs and
  // the client response free of potentially sensitive error contents.
  const internalError = new InternalError('An unexpected error occurred', {
    originalError: config.isDevelopment ? err.message : undefined,
  });
  childLogger.error(
    {
      errorName: err.name,
      ...(config.isDevelopment ? { errorMessage: err.message, stack: err.stack } : {}),
      requestId,
    },
    'Unhandled error',
  );
  const route = normalizeRouteLabel(req.baseUrl ?? '', req.route?.path, req.path);
  captureException(err, {
    requestId,
    userId: getRequestContext()?.userId,
    method: req.method,
    route,
    statusCode: 500,
  });
  sendAlertInBackground({
    key: `http-5xx:${req.method}:${route}`,
    severity: 'critical',
    title: 'Unhandled API error',
    message: 'An unexpected server error occurred.',
    context: {
      method: req.method,
      route,
      statusCode: 500,
      requestId,
    },
  });
  return sendError(res, internalError, childLogger);
}

function sendError(res: Response, error: AppError, childLogger: typeof logger) {
  const statusCode = error.statusCode;

  if (isOperationalError(error)) {
    childLogger.warn({ code: error.code, message: error.message }, 'Operational error');
  } else {
    childLogger.error({ code: error.code, message: error.message }, 'Programming error');
  }

  if (statusCode === 429 && typeof error.details?.retryAfter === 'number') {
    res.setHeader('Retry-After', String(error.details.retryAfter));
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
  TReq extends Request = Request,
>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: TReq, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
