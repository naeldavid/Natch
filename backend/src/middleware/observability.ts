import type { Request, Response, NextFunction } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { config } from '../config/index.js';
import { logger } from '../shared/logger.js';
import { runWithRequestContext } from '../shared/requestContext.js';
import {
  httpRequestDurationSeconds,
  httpRequestsInFlight,
  httpRequestsTotal,
  normalizeRouteLabel,
} from '../shared/metrics.js';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

function resolveRequestId(req: Request): string {
  const raw = req.headers['x-request-id'];
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  return candidate && SAFE_REQUEST_ID.test(candidate) ? candidate : randomUUID();
}

/**
 * Generates/propagates a safe request correlation ID and binds it to async
 * logging context. Also logs one structured access record per request.
 */
export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const requestId = resolveRequestId(req);
  req.headers['x-request-id'] = requestId;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);

  const startedAt = process.hrtime.bigint();
  httpRequestsInFlight.inc();
  let recorded = false;

  const record = (aborted: boolean) => {
    if (recorded) return;
    recorded = true;
    httpRequestsInFlight.dec();
    const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
    const statusCode = aborted && !res.headersSent ? 499 : res.statusCode;
    const route = normalizeRouteLabel(
      req.baseUrl ?? '',
      req.route?.path,
      req.path,
    );
    const labels = {
      method: req.method,
      route,
      status: String(statusCode),
    };
    httpRequestsTotal.inc(labels);
    httpRequestDurationSeconds.observe(labels, durationSeconds);

    logger.info(
      {
        requestId,
        method: req.method,
        route,
        statusCode,
        durationMs: Math.round(durationSeconds * 1000),
      },
      'http_request',
    );
  };

  res.once('finish', () => record(false));
  res.once('close', () => record(!res.writableEnded));

  runWithRequestContext({ requestId }, next);
}

/**
 * Server-side processing deadline. Returns the standard error envelope if a
 * handler has not responded before the configured timeout.
 */
export function createRequestTimeoutMiddleware(timeoutMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    let finished = false;
    const cleanup = () => {
      finished = true;
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      if (finished || res.writableEnded) return;
      logger.warn(
        {
          requestId: res.locals.requestId,
          method: req.method,
          route: normalizeRouteLabel(req.baseUrl ?? '', req.route?.path, req.path),
        },
        'Request timed out',
      );
      if (!res.headersSent) {
        res.status(504).json({
          error: {
            code: 'REQUEST_TIMEOUT',
            message: 'Request timed out',
          },
        });
      } else {
        res.destroy();
      }
    }, timeoutMs);
    timer.unref?.();

    res.once('finish', cleanup);
    res.once('close', cleanup);
    next();
  };
}

/**
 * Constant-time bearer-token check for /metrics.
 * In production an unset token fails closed (caller responds 404).
 */
export function isMetricsRequestAuthorized(req: Request): boolean {
  const configured = config.observability.metricsToken;
  if (!configured) return !config.isProduction;
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return false;
  const provided = Buffer.from(header.slice(7));
  const expected = Buffer.from(configured);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
