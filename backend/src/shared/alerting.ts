import { config } from '../config/index.js';
import { logger } from './logger.js';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface OperationalAlert {
  /** Stable key used to throttle duplicate alerts. */
  key: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  /** Non-sensitive structured context only (never secrets, tokens or PII). */
  context?: Record<string, string | number | boolean | null>;
}

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = globalThis.fetch.bind(globalThis);
const lastSentAt = new Map<string, number>();

const DEFAULT_THROTTLE_MS = 5 * 60 * 1000;

/** Test hook: replace fetch and clear throttle state. */
export function configureAlertingForTests(options: { fetchImpl?: FetchLike }): void {
  if (options.fetchImpl) fetchImpl = options.fetchImpl;
  lastSentAt.clear();
}

export function resetAlertingForTests(): void {
  fetchImpl = globalThis.fetch.bind(globalThis);
  lastSentAt.clear();
}

/**
 * Send an operational alert to the configured webhook.
 *
 * The payload is Slack-compatible (`text`) while also carrying structured
 * fields for generic webhooks. Delivery is best-effort and never throws;
 * duplicate alerts sharing a key are throttled in-process.
 */
export async function sendAlert(
  alert: OperationalAlert,
  options: { throttleMs?: number; force?: boolean } = {},
): Promise<boolean> {
  if (!config.observability.alertWebhook.configured || !config.observability.alertWebhook.url) {
    return false;
  }

  const now = Date.now();
  const throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
  const previous = lastSentAt.get(alert.key);
  if (!options.force && previous !== undefined && now - previous < throttleMs) {
    return false;
  }
  lastSentAt.set(alert.key, now);
  if (lastSentAt.size > 500) {
    for (const [key, sentAt] of lastSentAt) {
      if (now - sentAt > throttleMs) lastSentAt.delete(key);
    }
  }

  const payload = {
    text: `[${alert.severity.toUpperCase()}] ${alert.title}: ${alert.message}`,
    source: 'natch-backend',
    environment: config.nodeEnv,
    severity: alert.severity,
    title: alert.title,
    message: alert.message,
    context: alert.context ?? {},
    timestamp: new Date(now).toISOString(),
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  timeout.unref?.();
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.observability.alertWebhook.secret) {
      headers.Authorization = `Bearer ${config.observability.alertWebhook.secret}`;
    }
    const response = await fetchImpl(config.observability.alertWebhook.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      logger.warn({ status: response.status, alertKey: alert.key }, 'Alert webhook rejected');
      return false;
    }
    return true;
  } catch (error) {
    logger.warn(
      { alertKey: alert.key, errorName: error instanceof Error ? error.name : 'unknown' },
      'Alert webhook delivery failed',
    );
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function sendAlertInBackground(alert: OperationalAlert): void {
  void sendAlert(alert);
}
