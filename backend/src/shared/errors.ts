export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 500,
    public readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('VALIDATION_ERROR', message, 400, details);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super('UNAUTHENTICATED', message, 401);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super('FORBIDDEN', message, 403);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string, id?: string) {
    super('NOT_FOUND', `${resource}${id ? ` (${id})` : ''} not found`, 404);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('CONFLICT', message, 409, details);
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests', retryAfter?: number) {
    super('RATE_LIMITED', message, 429, retryAfter ? { retryAfter } : undefined);
    this.name = 'RateLimitError';
  }
}

export class PaymentError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('PAYMENT_FAILED', message, 402, details);
    this.name = 'PaymentError';
  }
}

export class InternalError extends AppError {
  constructor(message = 'Internal server error', details?: Record<string, unknown>) {
    super('INTERNAL_ERROR', message, 500, details);
    this.name = 'InternalError';
  }
}

/** A required infrastructure dependency is temporarily unavailable. */
export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable',
    code = 'SERVICE_UNAVAILABLE',
    details?: Record<string, unknown>,
  ) {
    super(code, message, 503, details);
    this.name = 'ServiceUnavailableError';
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Request payload too large') {
    super('PAYLOAD_TOO_LARGE', message, 413);
    this.name = 'PayloadTooLargeError';
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Unsupported media type') {
    super('UNSUPPORTED_MEDIA_TYPE', message, 415);
    this.name = 'UnsupportedMediaTypeError';
  }
}

/** Request exceeded the configured server-side processing deadline. */
export class RequestTimeoutError extends AppError {
  constructor(message = 'Request timed out') {
    super('REQUEST_TIMEOUT', message, 504);
    this.name = 'RequestTimeoutError';
  }
}

/**
 * The global commission rate has not been configured by an administrator.
 * Payment processing is intentionally blocked until it is set.
 */
export class CommissionNotConfiguredError extends AppError {
  constructor() {
    super(
      'COMMISSION_NOT_CONFIGURED',
      'La commission globale n\'est pas encore configurée. Les paiements sont désactivés.',
      503,
    );
    this.name = 'CommissionNotConfiguredError';
  }
}

/** A feature or integration is disabled by platform configuration. */
export class FeatureDisabledError extends AppError {
  constructor(feature: string) {
    super(
      'FEATURE_DISABLED',
      `La fonctionnalité "${feature}" est désactivée sur la plateforme.`,
      503,
    );
    this.name = 'FeatureDisabledError';
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function isOperationalError(error: unknown): boolean {
  if (isAppError(error)) {
    return error.statusCode < 500;
  }
  return false;
}