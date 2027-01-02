/**
 * Apple Push Notification service (APNs) provider sender.
 *
 * Uses the token-based HTTP/2 provider API:
 *   - short-lived ES256 provider JWT signed with the team's .p8 key
 *     (never logged, never sent anywhere except Apple);
 *   - one request per device token to the sandbox or production host;
 *   - bounded retries for transient failures (429/5xx/network/timeout);
 *   - permanent token invalidation for 410 Unregistered and bad-device
 *     responses, delegated to the caller for database cleanup;
 *   - payload trimming to the 4 KiB APNs limit.
 *
 * Delivery is only reported as successful when APNs returns HTTP 200.
 * The transport is injectable so tests exercise JWT signing, retries,
 * invalidation and payload limits without real Apple credentials.
 */

import { sign, createPrivateKey } from 'node:crypto';
import http2 from 'node:http2';

export const APNS_MAX_PAYLOAD_BYTES = 4096;
const PROVIDER_TOKEN_TTL_MS = 50 * 60 * 1000;

export interface ApnsCredentials {
  keyId: string;
  teamId: string;
  bundleId: string;
  privateKeyPem: string;
  useSandbox: boolean;
  timeoutMs: number;
}

export interface ApnsMessage {
  token: string;
  title: string;
  body: string;
  type?: string;
  data?: unknown;
  collapseId?: string;
  expirationSeconds?: number;
}

export interface ApnsTransportRequest {
  host: string;
  method: 'POST';
  path: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
}

export interface ApnsTransportResponse {
  statusCode: number;
  headers?: Record<string, string | undefined>;
  body?: string;
}

export interface ApnsTransport {
  send(request: ApnsTransportRequest): Promise<ApnsTransportResponse>;
}

export type ApnsSendOutcome =
  | { status: 'sent'; apnsId?: string }
  | { status: 'invalid_token'; reason?: string; statusCode?: number }
  | {
      status: 'failed';
      reason?: string;
      statusCode?: number;
      retryable: boolean;
      attempts: number;
    };

const INVALID_TOKEN_REASONS = new Set([
  'BadDeviceToken',
  'DeviceTokenNotForTopic',
  'Unregistered',
]);

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

/**
 * Build an ES256 APNs provider authentication token (JWT).
 * Exported for verification in tests.
 */
export function createProviderToken(
  credentials: Pick<ApnsCredentials, 'keyId' | 'teamId' | 'privateKeyPem'>,
  issuedAtMs: number = Date.now(),
): string {
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: credentials.keyId }));
  const payload = base64url(
    JSON.stringify({
      iss: credentials.teamId,
      iat: Math.floor(issuedAtMs / 1000),
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signature = sign('sha256', Buffer.from(signingInput), {
    key: credentials.privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${signature.toString('base64url')}`;
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (Buffer.byteLength(value, 'utf8') <= maxBytes) return value;
  if (maxBytes <= 0) return '';
  let result = '';
  let bytes = 0;
  for (const char of value) {
    const charBytes = Buffer.byteLength(char, 'utf8');
    if (bytes + charBytes > maxBytes) break;
    result += char;
    bytes += charBytes;
  }
  return result;
}

/**
 * Build an APNs payload guaranteed to fit within the 4 KiB limit.
 * Custom data is dropped first, then the title/body are trimmed.
 */
export function buildApnsPayload(message: {
  title: string;
  body: string;
  type?: string;
  data?: unknown;
}): string {
  const build = (title: string, body: string, includeData: boolean) => {
    const payload: Record<string, unknown> = {
      aps: {
        alert: { title, body },
        sound: 'default',
      },
    };
    if (message.type || includeData) {
      payload.natch = {
        ...(message.type ? { type: message.type } : {}),
        ...(includeData && message.data !== undefined ? { data: message.data } : {}),
      };
    }
    return JSON.stringify(payload);
  };

  let includeData = message.data !== undefined;
  let title = message.title || 'Natch';
  let body = message.body ?? '';

  let payload = build(title, body, includeData);
  if (Buffer.byteLength(payload, 'utf8') > APNS_MAX_PAYLOAD_BYTES && includeData) {
    includeData = false;
    payload = build(title, body, includeData);
  }

  if (Buffer.byteLength(payload, 'utf8') <= APNS_MAX_PAYLOAD_BYTES) {
    return payload;
  }

  // Reserve room for JSON escaping overhead by trimming the combined text.
  const overhead = Buffer.byteLength(build('', '', false), 'utf8');
  const budget = Math.max(0, APNS_MAX_PAYLOAD_BYTES - overhead - 32);
  const titleBudget = Math.min(Buffer.byteLength(title, 'utf8'), Math.max(32, Math.floor(budget * 0.3)));
  title = truncateUtf8(title, titleBudget);
  const bodyBudget = Math.max(0, budget - Buffer.byteLength(title, 'utf8'));
  body = truncateUtf8(body, bodyBudget);
  payload = build(title, body, false);

  // Escaping can still push slightly over; trim further until it fits.
  while (Buffer.byteLength(payload, 'utf8') > APNS_MAX_PAYLOAD_BYTES && body.length > 0) {
    body = truncateUtf8(body, Math.max(0, Buffer.byteLength(body, 'utf8') - 16));
    payload = build(title, body, false);
  }
  return payload;
}

/** Default HTTP/2 transport. Reuses one connection per APNs host. */
export class Http2ApnsTransport implements ApnsTransport {
  private sessions = new Map<string, http2.ClientHttp2Session>();

  private getSession(host: string): http2.ClientHttp2Session {
    const existing = this.sessions.get(host);
    if (existing && !existing.destroyed && !existing.closed) {
      return existing;
    }
    const session = http2.connect(`https://${host}`);
    session.on('error', () => {
      // Request-level error handlers resolve/reject individual calls; this
      // listener prevents an unhandled session error event.
    });
    session.on('close', () => {
      if (this.sessions.get(host) === session) this.sessions.delete(host);
    });
    this.sessions.set(host, session);
    return session;
  }

  send(request: ApnsTransportRequest): Promise<ApnsTransportResponse> {
    return new Promise((resolve, reject) => {
      const session = this.getSession(request.host);
      const stream = session.request({
        ':method': request.method,
        ':path': request.path,
        ...request.headers,
      });
      let settled = false;
      let statusCode = 0;
      const chunks: Buffer[] = [];
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        stream.close(http2.constants.NGHTTP2_CANCEL);
        reject(new Error('APNs request timed out'));
      }, request.timeoutMs);
      timer.unref?.();

      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn();
      };

      stream.on('response', (headers) => {
        statusCode = Number(headers[':status'] ?? 0);
      });
      stream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      stream.on('error', (error) => {
        finish(() => reject(error));
      });
      stream.on('end', () => {
        finish(() =>
          resolve({
            statusCode,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      });
      stream.end(request.body);
    });
  }

  close(): void {
    for (const session of this.sessions.values()) {
      session.close();
    }
    this.sessions.clear();
  }
}

function parseReason(body: string | undefined): string | undefined {
  if (!body) return undefined;
  try {
    const parsed = JSON.parse(body) as { reason?: unknown };
    return typeof parsed.reason === 'string' ? parsed.reason.slice(0, 100) : undefined;
  } catch {
    return undefined;
  }
}

function retryDelayMs(attempt: number, response?: ApnsTransportResponse): number {
  const retryAfter = response?.headers?.['retry-after'];
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(seconds * 1000, 5_000);
    }
  }
  return Math.min(250 * 2 ** (attempt - 1), 2_000);
}

export class ApnsClient {
  private providerToken: string | null = null;
  private providerTokenIssuedAt = 0;

  constructor(
    private readonly credentials: ApnsCredentials,
    private readonly transport: ApnsTransport = new Http2ApnsTransport(),
    private readonly options: {
      now?: () => number;
      sleep?: (ms: number) => Promise<void>;
      maxAttempts?: number;
    } = {},
  ) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private sleep(ms: number): Promise<void> {
    if (this.options.sleep) return this.options.sleep(ms);
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms);
      timer.unref?.();
    });
  }

  private getProviderToken(forceRefresh = false): string {
    const now = this.now();
    if (
      forceRefresh ||
      !this.providerToken ||
      now - this.providerTokenIssuedAt >= PROVIDER_TOKEN_TTL_MS ||
      now < this.providerTokenIssuedAt
    ) {
      this.providerToken = createProviderToken(this.credentials, now);
      this.providerTokenIssuedAt = now;
    }
    return this.providerToken;
  }

  private refreshProviderToken(): void {
    this.providerToken = null;
    this.providerTokenIssuedAt = 0;
  }

  async send(message: ApnsMessage): Promise<ApnsSendOutcome> {
    const maxAttempts = this.options.maxAttempts ?? 3;
    const host = this.credentials.useSandbox
      ? 'api.sandbox.push.apple.com'
      : 'api.push.apple.com';
    const payload = buildApnsPayload(message);
    let tokenRefreshedOnce = false;
    let attempts = 0;

    while (attempts < maxAttempts) {
      attempts += 1;
      const headers: Record<string, string> = {
        authorization: `bearer ${this.getProviderToken()}`,
        'apns-topic': this.credentials.bundleId,
        'apns-push-type': 'alert',
        'apns-priority': '10',
        'content-type': 'application/json',
      };
      if (message.collapseId) {
        headers['apns-collapse-id'] = message.collapseId.slice(0, 64);
      }
      if (message.expirationSeconds !== undefined) {
        headers['apns-expiration'] = String(message.expirationSeconds);
      }

      let response: ApnsTransportResponse;
      try {
        response = await this.transport.send({
          host,
          method: 'POST',
          path: `/3/device/${encodeURIComponent(message.token)}`,
          headers,
          body: payload,
          timeoutMs: this.credentials.timeoutMs,
        });
      } catch (error) {
        if (attempts < maxAttempts) {
          await this.sleep(retryDelayMs(attempts));
          continue;
        }
        return {
          status: 'failed',
          reason: error instanceof Error ? error.name : 'NetworkError',
          retryable: true,
          attempts,
        };
      }

      if (response.statusCode === 200) {
        return { status: 'sent' };
      }

      const reason = parseReason(response.body);

      if (response.statusCode === 410 || (response.statusCode === 400 && reason && INVALID_TOKEN_REASONS.has(reason))) {
        return {
          status: 'invalid_token',
          reason: reason ?? 'Unregistered',
          statusCode: response.statusCode,
        };
      }

      if (response.statusCode === 403 && reason === 'ExpiredProviderToken') {
        if (!tokenRefreshedOnce) {
          tokenRefreshedOnce = true;
          this.refreshProviderToken();
          attempts -= 1; // token refresh retry does not consume a network retry
          continue;
        }
        return {
          status: 'failed',
          reason,
          statusCode: response.statusCode,
          retryable: false,
          attempts,
        };
      }

      const retryable = response.statusCode === 429 || response.statusCode >= 500;
      if (retryable && attempts < maxAttempts) {
        await this.sleep(retryDelayMs(attempts, response));
        continue;
      }

      return {
        status: 'failed',
        reason: reason ?? `HTTP_${response.statusCode}`,
        statusCode: response.statusCode,
        retryable,
        attempts,
      };
    }

    return { status: 'failed', reason: 'RetriesExhausted', retryable: true, attempts };
  }

  close(): void {
    if (this.transport instanceof Http2ApnsTransport) {
      this.transport.close();
    }
  }
}

export function parseApnsPrivateKey(pem: string): string {
  // Validate eagerly so misconfiguration surfaces as a clear setup error
  // without ever logging the key contents.
  createPrivateKey(pem);
  return pem;
}
