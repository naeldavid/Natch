import type { Request, Response, NextFunction } from 'express';
import type { ZodTypeAny } from 'zod';
import { ValidationError } from '../shared/errors.js';

/**
 * Zod validation middleware.
 *
 * NOTE on the `as typeof req.x` casts: Express types req.query/req.params as
 * ParsedQs/ParamsDictionary, while Zod schemas describe the *validated*
 * shape the routes actually consume. Routes read these values through their
 * own explicit type assertions at the call site (see routes files), so the
 * cast here only satisfies Express's types — the schema output is the single
 * source of truth for what handlers receive.
 */

function validationErrors(error: { errors: Array<{ path: (string | number)[]; message: string; code: string }> }) {
  return {
    errors: error.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
      code: e.code,
    })),
  };
}

export function validateBody(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      throw new ValidationError('Invalid request body', validationErrors(result.error));
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      throw new ValidationError('Invalid query parameters', validationErrors(result.error));
    }
    req.query = result.data as typeof req.query;
    next();
  };
}

export function validateParams(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      throw new ValidationError('Invalid route parameters', validationErrors(result.error));
    }
    req.params = result.data as typeof req.params;
    next();
  };
}