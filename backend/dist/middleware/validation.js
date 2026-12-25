import { ValidationError } from '../shared/errors.js';
export function validateBody(schema) {
    return (req, _res, next) => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            throw new ValidationError('Invalid request body', {
                errors: result.error.errors.map(e => ({
                    field: e.path.join('.'),
                    message: e.message,
                    code: e.code,
                })),
            });
        }
        req.body = result.data;
        next();
    };
}
export function validateQuery(schema) {
    return (req, _res, next) => {
        const result = schema.safeParse(req.query);
        if (!result.success) {
            throw new ValidationError('Invalid query parameters', {
                errors: result.error.errors.map(e => ({
                    field: e.path.join('.'),
                    message: e.message,
                    code: e.code,
                })),
            });
        }
        req.query = result.data;
        next();
    };
}
export function validateParams(schema) {
    return (req, _res, next) => {
        const result = schema.safeParse(req.params);
        if (!result.success) {
            throw new ValidationError('Invalid route parameters', {
                errors: result.error.errors.map(e => ({
                    field: e.path.join('.'),
                    message: e.message,
                    code: e.code,
                })),
            });
        }
        req.params = result.data;
        next();
    };
}
//# sourceMappingURL=validation.js.map