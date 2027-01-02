import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';
import { config } from '../config/index.js';

/**
 * Prometheus metrics registry.
 *
 * Labels are intentionally bounded (HTTP method, normalized route, status
 * class, limiter name, dependency component, result). User IDs, emails, URLs
 * with query strings and other high-cardinality/sensitive values are never
 * used as labels.
 */
export const metricsRegistry = new Registry();
metricsRegistry.setDefaultLabels({
  service: 'natch-backend',
  environment: config.nodeEnv,
});

collectDefaultMetrics({ register: metricsRegistry, prefix: 'natch_' });

export const appInfo = new Gauge({
  name: 'natch_app_info',
  help: 'Application build information',
  labelNames: ['version'] as const,
  registers: [metricsRegistry],
});
appInfo.set({ version: '2.0.0' }, 1);

export const httpRequestsTotal = new Counter({
  name: 'natch_http_requests_total',
  help: 'Total HTTP requests handled',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new Histogram({
  name: 'natch_http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'] as const,
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

export const httpRequestsInFlight = new Gauge({
  name: 'natch_http_requests_in_flight',
  help: 'HTTP requests currently being processed',
  registers: [metricsRegistry],
});

export const rateLimitDeniedTotal = new Counter({
  name: 'natch_rate_limit_denied_total',
  help: 'Requests rejected by rate limiting',
  labelNames: ['limiter'] as const,
  registers: [metricsRegistry],
});

export const rateLimitStoreErrorsTotal = new Counter({
  name: 'natch_rate_limit_store_errors_total',
  help: 'Rate-limit store failures',
  labelNames: ['limiter', 'mode'] as const,
  registers: [metricsRegistry],
});

export const dependencyHealth = new Gauge({
  name: 'natch_dependency_health',
  help: 'Dependency readiness (1 = up, 0 = down, -1 = disabled)',
  labelNames: ['component'] as const,
  registers: [metricsRegistry],
});

export const paymentWebhookEventsTotal = new Counter({
  name: 'natch_payment_webhook_events_total',
  help: 'Payment webhook events processed',
  labelNames: ['provider', 'result'] as const,
  registers: [metricsRegistry],
});

export const pushNotificationsTotal = new Counter({
  name: 'natch_push_notifications_total',
  help: 'APNs push delivery attempts by result',
  labelNames: ['result'] as const,
  registers: [metricsRegistry],
});

export async function renderMetrics(): Promise<{
  contentType: string;
  body: string;
}> {
  return {
    contentType: metricsRegistry.contentType,
    body: await metricsRegistry.metrics(),
  };
}

export function normalizeRouteLabel(
  baseUrl: string,
  routePath: string | undefined,
  fallbackPath: string,
): string {
  if (routePath) {
    const raw = `${baseUrl}${routePath}`.replace(/\/+/g, '/');
    return raw.length > 120 ? raw.slice(0, 120) : raw;
  }
  // Unmatched paths can contain arbitrary IDs/tokens. Collapse them.
  return fallbackPath === '' ? '/' : 'unmatched';
}

export function statusClass(statusCode: number): string {
  return `${Math.floor(statusCode / 100)}xx`;
}
