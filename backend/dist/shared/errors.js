export class AppError extends Error {
    code;
    statusCode;
    details;
    constructor(code, message, statusCode = 500, details) {
        super(message);
        this.code = code;
        this.statusCode = statusCode;
        this.details = details;
        this.name = 'AppError';
        Error.captureStackTrace(this, this.constructor);
    }
}
export class ValidationError extends AppError {
    constructor(message, details) {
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
    constructor(resource, id) {
        super('NOT_FOUND', `${resource}${id ? ` (${id})` : ''} not found`, 404);
        this.name = 'NotFoundError';
    }
}
export class ConflictError extends AppError {
    constructor(message, details) {
        super('CONFLICT', message, 409, details);
        this.name = 'ConflictError';
    }
}
export class RateLimitError extends AppError {
    constructor(message = 'Too many requests', retryAfter) {
        super('RATE_LIMITED', message, 429, retryAfter ? { retryAfter } : undefined);
        this.name = 'RateLimitError';
    }
}
export class PaymentError extends AppError {
    constructor(message, details) {
        super('PAYMENT_FAILED', message, 402, details);
        this.name = 'PaymentError';
    }
}
export class InternalError extends AppError {
    constructor(message = 'Internal server error', details) {
        super('INTERNAL_ERROR', message, 500, details);
        this.name = 'InternalError';
    }
}
export function isAppError(error) {
    return error instanceof AppError;
}
export function isOperationalError(error) {
    if (isAppError(error)) {
        return error.statusCode < 500;
    }
    return false;
}
//# sourceMappingURL=errors.js.map