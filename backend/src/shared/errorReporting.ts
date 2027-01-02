import * as Sentry from '@sentry/node';
import { config } from '../config/index.js';
import { logger } from './logger.js';

let initialized = false;

export interface ErrorReportContext {
  requestId?: string;
  userId?: string;
  method?: string;
  route?: string;
  statusCode?: number;
}

const SENSITIVE_KEY = /(password|passcode|token|secret|authorization|cookie|api[_-]?key|email|phone|body|content)/i;
const SENSITIVE_HEADERS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'proxy-authorization',
]);

function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, depth + 1));
  }
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) {
      result[key] = '[REDACTED]';
    } else {
      result[key] = scrubValue(entry, depth + 1);
    }
  }
  return result;
}

/**
 * Remove request bodies, cookies/credentials, PII and document content before
 * an event leaves the process. Exported for unit tests.
 */
export function sanitizeSentryEvent<T extends Sentry.Event>(event: T): T {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.headers) {
      for (const key of Object.keys(event.request.headers)) {
        if (SENSITIVE_HEADERS.has(key.toLowerCase())) {
          delete event.request.headers[key];
        }
      }
    }
  }
  if (event.user) {
    event.user = event.user.id ? { id: event.user.id } : {};
  }
  if (event.extra) {
    event.extra = scrubValue(event.extra) as Record<string, unknown>;
  }
  if (event.contexts) {
    event.contexts = scrubValue(event.contexts) as typeof event.contexts;
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => ({
      ...breadcrumb,
      data: breadcrumb.data
        ? (scrubValue(breadcrumb.data) as Record<string, unknown>)
        : breadcrumb.data,
    }));
  }
  return event;
}

/**
 * Initialize optional Sentry error reporting.
 *
 * No-op when SENTRY_DSN is unset. PII (cookies, bodies, headers, email/phone)
 * is disabled at the SDK level and scrubbed again in beforeSend as defense in
 * depth. User identification uses opaque database IDs only.
 */
export function initErrorReporting(): boolean {
  if (initialized) return true;
  const sentry = config.observability.sentry;
  if (!sentry.configured || !sentry.dsn) return false;

  Sentry.init({
    dsn: sentry.dsn,
    environment: sentry.environment,
    release: sentry.release,
    tracesSampleRate: sentry.tracesSampleRate,
    sendDefaultPii: false,
    beforeSend(event) {
      return sanitizeSentryEvent(event);
    },
  });
  initialized = true;
  logger.info('Error reporting initialized');
  return true;
}

export function captureException(error: unknown, context: ErrorReportContext = {}): void {
  if (!initialized) return;
  Sentry.withScope((scope) => {
    if (context.requestId) scope.setTag('requestId', context.requestId);
    if (context.userId) scope.setUser({ id: context.userId });
    if (context.method) scope.setTag('http.method', context.method);
    if (context.route) scope.setTag('http.route', context.route);
    if (context.statusCode !== undefined) {
      scope.setTag('http.status_code', String(context.statusCode));
    }
    Sentry.captureException(error);
  });
}

export async function flushErrorReporting(timeoutMs = 2_000): Promise<void> {
  if (!initialized) return;
  try {
    await Sentry.flush(timeoutMs);
  } catch (error) {
    logger.warn(
      { errorName: error instanceof Error ? error.name : 'UnknownError' },
      'Error reporting flush failed',
    );
  }
}

export function resetErrorReportingForTests(): void {
  initialized = false;
}
