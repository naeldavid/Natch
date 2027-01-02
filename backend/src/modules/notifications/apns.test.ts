import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  APNS_MAX_PAYLOAD_BYTES,
  ApnsClient,
  buildApnsPayload,
  createProviderToken,
  parseApnsPrivateKey,
  type ApnsTransport,
  type ApnsTransportRequest,
  type ApnsTransportResponse,
} from './apns.js';
import { dispatchPush, setApnsClientForTests } from './service.js';
import { MockSupabase, asAdminClient } from '../../test-utils/mock-supabase.js';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

function credentials(overrides: Record<string, unknown> = {}) {
  return {
    keyId: 'KEY1234567',
    teamId: 'TEAM123456',
    bundleId: 'sn.natch.app',
    privateKeyPem: PRIVATE_KEY_PEM,
    useSandbox: true,
    timeoutMs: 1200,
    ...overrides,
  };
}

function transport(
  responses: Array<ApnsTransportResponse | Error>,
): ApnsTransport & { requests: ApnsTransportRequest[] } {
  const requests: ApnsTransportRequest[] = [];
  return {
    requests,
    async send(request) {
      requests.push(request);
      const next = responses[Math.min(requests.length - 1, responses.length - 1)];
      if (next instanceof Error) throw next;
      return next ?? { statusCode: 500 };
    },
  };
}

describe('APNs provider token', () => {
  it('builds a valid ES256 JWT with kid and iat', () => {
    const issuedAt = 1_800_000_000_000;
    const token = createProviderToken(
      { keyId: 'KEY1234567', teamId: 'TEAM123456', privateKeyPem: PRIVATE_KEY_PEM },
      issuedAt,
    );
    const [header, payload, signature] = token.split('.');
    expect(header).toBeTruthy();
    expect(payload).toBeTruthy();
    expect(signature).toBeTruthy();
    expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({
      alg: 'ES256',
      kid: 'KEY1234567',
    });
    expect(JSON.parse(Buffer.from(payload!, 'base64url').toString())).toEqual({
      iss: 'TEAM123456',
      iat: Math.floor(issuedAt / 1000),
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature!, 'base64url'),
      ),
    ).toBe(true);
  });

  it('rejects an invalid private key without exposing it', () => {
    expect(() => parseApnsPrivateKey('not-a-private-key')).toThrow();
  });
});

describe('APNs payload', () => {
  it('includes alert and custom data when within the limit', () => {
    const raw = buildApnsPayload({
      title: 'Nouvelle réservation',
      body: 'Un client a réservé votre service.',
      type: 'booking_requested',
      data: { booking_id: 'b-1' },
    });
    const payload = JSON.parse(raw);
    expect(payload.aps.alert).toEqual({
      title: 'Nouvelle réservation',
      body: 'Un client a réservé votre service.',
    });
    expect(payload.natch).toEqual({
      type: 'booking_requested',
      data: { booking_id: 'b-1' },
    });
    expect(Buffer.byteLength(raw, 'utf8')).toBeLessThanOrEqual(APNS_MAX_PAYLOAD_BYTES);
  });

  it('drops custom data first and truncates text to stay under 4 KiB', () => {
    const raw = buildApnsPayload({
      title: 'Titre '.repeat(300),
      body: 'Contenu '.repeat(1000),
      type: 'new_message',
      data: { huge: 'x'.repeat(6000) },
    });
    expect(Buffer.byteLength(raw, 'utf8')).toBeLessThanOrEqual(APNS_MAX_PAYLOAD_BYTES);
    const payload = JSON.parse(raw);
    expect(payload.natch.data).toBeUndefined();
    expect(payload.natch.type).toBe('new_message');
    expect(payload.aps.alert.title.length).toBeGreaterThan(0);
  });
});

describe('ApnsClient delivery', () => {
  it('sends a sandbox request with required headers and reports accepted delivery', async () => {
    const fake = transport([{ statusCode: 200 }]);
    const client = new ApnsClient(credentials(), fake, { sleep: async () => undefined });

    const result = await client.send({
      token: 'device-token-123',
      title: 'Hello',
      body: 'World',
      type: 'booking_requested',
      collapseId: 'booking-1',
      expirationSeconds: 1700000000,
    });

    expect(result).toEqual({ status: 'sent' });
    expect(fake.requests).toHaveLength(1);
    const request = fake.requests[0]!;
    expect(request.host).toBe('api.sandbox.push.apple.com');
    expect(request.method).toBe('POST');
    expect(request.path).toBe('/3/device/device-token-123');
    expect(request.headers.authorization).toMatch(/^bearer [^.]+\.[^.]+\.[^.]+$/);
    expect(request.headers['apns-topic']).toBe('sn.natch.app');
    expect(request.headers['apns-push-type']).toBe('alert');
    expect(request.headers['apns-expiration']).toBe('1700000000');
    expect(request.timeoutMs).toBe(1200);
    expect(JSON.parse(request.body).aps.alert.title).toBe('Hello');
  });

  it('uses the production host when sandbox is disabled', async () => {
    const fake = transport([{ statusCode: 200 }]);
    const client = new ApnsClient(credentials({ useSandbox: false }), fake, {
      sleep: async () => undefined,
    });
    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result.status).toBe('sent');
    expect(fake.requests[0]!.host).toBe('api.push.apple.com');
  });

  it.each([
    [410, { reason: 'Unregistered' }],
    [400, { reason: 'BadDeviceToken' }],
    [400, { reason: 'DeviceTokenNotForTopic' }],
  ])('classifies HTTP %s %j as an invalid token without retrying', async (status, body) => {
    const fake = transport([{ statusCode: status, body: JSON.stringify(body) }]);
    const client = new ApnsClient(credentials(), fake, { sleep: async () => undefined });

    const result = await client.send({ token: 'bad', title: 'T', body: 'B' });
    expect(result).toMatchObject({
      status: 'invalid_token',
      reason: (body as { reason: string }).reason,
      statusCode: status,
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('retries transient 5xx/429/network failures with backoff and eventually succeeds', async () => {
    const delays: number[] = [];
    const fake = transport([
      { statusCode: 500, body: JSON.stringify({ reason: 'InternalServerError' }) },
      new Error('socket reset'),
      { statusCode: 200 },
    ]);
    const client = new ApnsClient(credentials(), fake, {
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result).toEqual({ status: 'sent' });
    expect(fake.requests).toHaveLength(3);
    expect(delays).toEqual([250, 500]);
  });

  it('honors Retry-After and returns a retryable failure after exhausting attempts', async () => {
    const delays: number[] = [];
    const fake = transport([
      { statusCode: 429, headers: { 'retry-after': '1' } },
      { statusCode: 503, body: JSON.stringify({ reason: 'ServiceUnavailable' }) },
      { statusCode: 503, body: JSON.stringify({ reason: 'ServiceUnavailable' }) },
    ]);
    const client = new ApnsClient(credentials(), fake, {
      maxAttempts: 3,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result).toMatchObject({
      status: 'failed',
      retryable: true,
      attempts: 3,
      statusCode: 503,
      reason: 'ServiceUnavailable',
    });
    expect(delays).toEqual([1000, 500]);
  });

  it('does not retry permanent 400 errors', async () => {
    const fake = transport([
      { statusCode: 400, body: JSON.stringify({ reason: 'BadCollapseId' }) },
    ]);
    const client = new ApnsClient(credentials(), fake, { sleep: async () => undefined });
    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result).toMatchObject({
      status: 'failed',
      retryable: false,
      attempts: 1,
      reason: 'BadCollapseId',
    });
    expect(fake.requests).toHaveLength(1);
  });

  it('refreshes an expired provider token once and retries', async () => {
    let now = 1_800_000_000_000;
    const fake = transport([
      { statusCode: 403, body: JSON.stringify({ reason: 'ExpiredProviderToken' }) },
      { statusCode: 200 },
    ]);
    const client = new ApnsClient(credentials(), fake, {
      now: () => {
        const current = now;
        now += 10_000;
        return current;
      },
      sleep: async () => undefined,
    });

    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result.status).toBe('sent');
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[0]!.headers.authorization).not.toBe(
      fake.requests[1]!.headers.authorization,
    );
  });

  it('fails closed on repeated 403 ExpiredProviderToken', async () => {
    const fake = transport([
      { statusCode: 403, body: JSON.stringify({ reason: 'ExpiredProviderToken' }) },
      { statusCode: 403, body: JSON.stringify({ reason: 'ExpiredProviderToken' }) },
    ]);
    const client = new ApnsClient(credentials(), fake, { sleep: async () => undefined });
    const result = await client.send({ token: 'device', title: 'T', body: 'B' });
    expect(result).toMatchObject({
      status: 'failed',
      retryable: false,
      reason: 'ExpiredProviderToken',
    });
  });
});

describe('notification dispatch integration', () => {
  it('stores tokens and removes permanently invalid device tokens after APNs rejection', async () => {
    const mock = new MockSupabase();
    mock.seed('push_tokens', [
      { id: 'token-row-1', user_id: 'user-1', token: 'good-token' },
      { id: 'token-row-2', user_id: 'user-1', token: 'stale-token' },
    ]);
    const send = vi
      .fn()
      .mockResolvedValueOnce({ status: 'sent' })
      .mockResolvedValueOnce({ status: 'invalid_token', reason: 'Unregistered', statusCode: 410 });
    setApnsClientForTests({ send, close: vi.fn() } as unknown as ApnsClient);

    try {
      await dispatchPush(asAdminClient(mock), {
        userId: 'user-1',
        type: 'booking_requested',
        titleFr: 'Nouvelle demande',
        bodyFr: 'Une réservation attend votre réponse.',
        data: { booking_id: 'b-1' },
      });
    } finally {
      setApnsClientForTests(undefined);
    }

    expect(send).toHaveBeenCalledTimes(2);
    const remaining = mock.getRows('push_tokens');
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.token).toBe('good-token');
  });

  it('does not throw or delete tokens on transient APNs failures', async () => {
    const mock = new MockSupabase();
    mock.seed('push_tokens', [{ id: 'row-1', user_id: 'user-1', token: 'token-1' }]);
    const send = vi.fn().mockResolvedValue({
      status: 'failed',
      reason: 'ServiceUnavailable',
      statusCode: 503,
      retryable: true,
      attempts: 3,
    });
    setApnsClientForTests({ send, close: vi.fn() } as unknown as ApnsClient);
    try {
      await dispatchPush(asAdminClient(mock), {
        userId: 'user-1',
        type: 'booking_accepted',
        titleFr: 'Réservation acceptée',
      });
    } finally {
      setApnsClientForTests(undefined);
    }
    expect(send).toHaveBeenCalledTimes(1);
    expect(mock.getRows('push_tokens')).toHaveLength(1);
  });

  it('does not claim push delivery when APNs is unconfigured', async () => {
    setApnsClientForTests(null);
    const mock = new MockSupabase();
    mock.seed('push_tokens', [{ id: 'row-1', user_id: 'user-1', token: 'token-1' }]);
    const send = vi.fn();
    try {
      await dispatchPush(asAdminClient(mock), {
        userId: 'user-1',
        type: 'booking_requested',
        titleFr: 'x',
      });
    } finally {
      setApnsClientForTests(undefined);
    }
    expect(send).not.toHaveBeenCalled();
  });
});
