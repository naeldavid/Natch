import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const hoisted = vi.hoisted(() => ({
  // Assigned in beforeAll after importing MockSupabase.
  sharedMock: null as unknown,
  tokenUsers: new Map<string, string>(),
}));

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: () => hoisted.sharedMock,
  createUserClient: (token: string) => ({
    auth: {
      getUser: async () => {
        const id = hoisted.tokenUsers.get(token);
        return id
          ? { data: { user: { id, email: `${id}@example.test` } }, error: null }
          : { data: { user: null }, error: { message: 'invalid token' } };
      },
    },
    from: (table: string) => (hoisted.sharedMock as { from(t: string): unknown }).from(table),
  }),
}));

import { MockSupabase } from '../../test-utils/mock-supabase.js';
import { config } from '../../config/index.js';
import { setVerificationStorageForTests, getVerificationStorage } from './documentStorage.js';
import { app } from '../../index.js';

const PROVIDER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROVIDER2_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROVIDER_USER = '11111111-1111-4111-8111-111111111111';
const PROVIDER2_USER = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_USER = '33333333-3333-4333-8333-333333333333';
const ADMIN_USER = '44444444-4444-4444-8444-444444444444';
const SECRET = 'local-test-signing-secret-0123456789abcdef';

const PNG_BYTES = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('natch-private-verification-document'),
]);
const PNG_BYTES_V2 = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('natch-private-verification-document-replacement'),
]);

let mock: MockSupabase;
let storageDir: string;
let removeSpy: ReturnType<typeof vi.fn>;

function resetStore(): void {
  mock.seed('users', [
    {
      id: PROVIDER_USER,
      email: 'provider@example.test',
      role: 'provider',
      email_verified: true,
      is_active: true,
      deleted_at: null,
    },
    {
      id: PROVIDER2_USER,
      email: 'provider2@example.test',
      role: 'provider',
      email_verified: true,
      is_active: true,
      deleted_at: null,
    },
    {
      id: CUSTOMER_USER,
      email: 'customer@example.test',
      role: 'customer',
      email_verified: true,
      is_active: true,
      deleted_at: null,
    },
    {
      id: ADMIN_USER,
      email: 'admin@example.test',
      role: 'admin',
      email_verified: true,
      is_active: true,
      deleted_at: null,
    },
  ]);
  mock.seed('provider_profiles', [
    {
      id: PROVIDER_ID,
      user_id: PROVIDER_USER,
      verification_status: 'unverified',
      business_name: 'Provider One',
      created_at: '2026-01-01T00:00:00Z',
    },
    {
      id: PROVIDER2_ID,
      user_id: PROVIDER2_USER,
      verification_status: 'unverified',
      business_name: 'Provider Two',
      created_at: '2026-01-01T00:00:00Z',
    },
  ]);
  mock.seed('provider_verification_documents', []);
  mock.seed('admin_audit_logs', []);
  mock.seed('provider_verification_history', []);
}

async function uploadDocument(
  token: string,
  options: {
    documentType?: string;
    fileName?: string;
    contentType?: string;
    data?: Buffer;
  } = {},
) {
  const query = new URLSearchParams({
    documentType: options.documentType ?? 'national_id',
    ...(options.fileName ? { fileName: options.fileName } : {}),
  });
  return request(app)
    .post(`/api/v1/providers/me/verification/documents?${query.toString()}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', options.contentType ?? 'image/png')
    .send(options.data ?? PNG_BYTES);
}

beforeAll(() => {
  storageDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'natch-storage-api-'));
  const storageConfig = config.storage as unknown as {
    driver: 'local' | 'supabase';
    localDir?: string;
    verificationSigningSecret?: string;
  };
  storageConfig.driver = 'local';
  storageConfig.localDir = storageDir;
  storageConfig.verificationSigningSecret = SECRET;
  setVerificationStorageForTests(null);

  // Spy on the storage's remove method
  removeSpy = vi.fn();
  const storage = getVerificationStorage();
  vi.spyOn(storage, 'remove').mockImplementation(async (objectPath: string) => {
    removeSpy(objectPath);
    const target = path.join(storageDir, objectPath);
    try {
      await fs.unlink(target);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') throw error;
    }
  });

  hoisted.tokenUsers.set('provider-token', PROVIDER_USER);
  hoisted.tokenUsers.set('provider2-token', PROVIDER2_USER);
  hoisted.tokenUsers.set('customer-token', CUSTOMER_USER);
  hoisted.tokenUsers.set('admin-token', ADMIN_USER);
});

afterAll(() => {
  setVerificationStorageForTests(null);
  fsSync.rmSync(storageDir, { recursive: true, force: true });
});

beforeEach(() => {
  fsSync.rmSync(storageDir, { recursive: true, force: true });
  fsSync.mkdirSync(storageDir, { recursive: true });
  mock = new MockSupabase();
  hoisted.sharedMock = mock;
  resetStore();
});

describe('private verification document upload', () => {
  it('requires authentication and a provider profile', async () => {
    const unauthenticated = await request(app)
      .post('/api/v1/providers/me/verification/documents?documentType=national_id')
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(unauthenticated.status).toBe(401);

    const customer = await uploadDocument('customer-token');
    expect(customer.status).toBe(404);
    expect(mock.getRows('provider_verification_documents')).toHaveLength(0);
  });

  it('rejects non-allowlisted MIME types and spoofed content', async () => {
    const text = await uploadDocument('provider-token', {
      contentType: 'text/plain',
      data: Buffer.from('not an image'),
    });
    expect(text.status).toBe(415);
    expect(text.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    const svg = await uploadDocument('provider-token', {
      contentType: 'image/svg+xml',
      data: Buffer.from('<svg></svg>'),
    });
    expect(svg.status).toBe(415);

    const spoofed = await uploadDocument('provider-token', {
      contentType: 'image/png',
      data: Buffer.from('this is really text'),
    });
    expect(spoofed.status).toBe(400);
    expect(spoofed.body.error.code).toBe('VALIDATION_ERROR');
    expect(mock.getRows('provider_verification_documents')).toHaveLength(0);
  });

  it('rejects oversized uploads before storage', async () => {
    const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(4096)]);
    const res = await uploadDocument('provider-token', { data: oversized });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(mock.getRows('provider_verification_documents')).toHaveLength(0);
    expect(fsSync.readdirSync(storageDir)).toHaveLength(0);
  });

  it('stores the object privately with a server-generated path and checksum', async () => {
    const res = await uploadDocument('provider-token', {
      fileName: '../../CNI<bad>.png',
    });
    expect(res.status).toBe(201);
    const doc = res.body.data.document;
    expect(doc.provider_id).toBe(PROVIDER_ID);
    expect(doc.file_path).toMatch(
      new RegExp(`^providers/${PROVIDER_ID}/verification/[0-9a-f-]{36}\\.png$`),
    );
    expect(doc.file_path).not.toContain('..');
    expect(doc.file_name).toBe('CNIbad.png');
    expect(doc.mime_type).toBe('image/png');
    expect(doc.file_size_bytes).toBe(PNG_BYTES.length);
    expect(doc.checksum_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(doc.status).toBe('pending');
    expect(doc).not.toHaveProperty('public_url');
    expect(JSON.stringify(res.body)).not.toContain('data:image');
    expect(fsSync.existsSync(path.join(storageDir, doc.file_path))).toBe(true);

    const audits = mock.getRows('admin_audit_logs');
    expect(audits.some((row) => row.action === 'provider.document_uploaded')).toBe(true);
  });
});

describe('private verification document download authorization', () => {
  async function createDoc(token = 'provider-token') {
    const res = await uploadDocument(token);
    expect(res.status).toBe(201);
    return res.body.data.document as { id: string; file_path: string };
  }

  it('issues a short-lived signed URL only to the owning provider', async () => {
    const doc = await createDoc();

    const unauthenticated = await request(app).get(
      `/api/v1/providers/me/verification/documents/${doc.id}/download`,
    );
    expect(unauthenticated.status).toBe(401);

    const otherProvider = await request(app)
      .get(`/api/v1/providers/me/verification/documents/${doc.id}/download`)
      .set('Authorization', 'Bearer provider2-token');
    expect(otherProvider.status).toBe(404);

    const owner = await request(app)
      .get(`/api/v1/providers/me/verification/documents/${doc.id}/download`)
      .set('Authorization', 'Bearer provider-token');
    expect(owner.status).toBe(200);
    const link = owner.body.data;
    expect(link.url).toContain('/api/v1/storage/verification-documents/content?');
    expect(link.expiresInSeconds).toBe(300);
    expect(link.mimeType).toBe('image/png');

    const parsed = new URL(link.url);
    const content = await request(app).get(`${parsed.pathname}${parsed.search}`);
    expect(content.status).toBe(200);
    expect(content.headers['content-type']).toContain('image/png');
    expect(content.headers['cache-control']).toContain('no-store');
    expect(content.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(content.body).equals(PNG_BYTES)).toBe(true);

    const audits = mock.getRows('admin_audit_logs');
    expect(
      audits.some(
        (row) => row.action === 'provider.document_downloaded' && row.actor_role === 'provider',
      ),
    ).toBe(true);
  });

  it('allows admins to download any provider document and audits it', async () => {
    const doc = await createDoc();

    const forbidden = await request(app)
      .get(
        `/api/v1/admin/providers/${PROVIDER_ID}/verification/documents/${doc.id}/download`,
      )
      .set('Authorization', 'Bearer customer-token');
    expect(forbidden.status).toBe(403);

    const admin = await request(app)
      .get(
        `/api/v1/admin/providers/${PROVIDER_ID}/verification/documents/${doc.id}/download`,
      )
      .set('Authorization', 'Bearer admin-token');
    expect(admin.status).toBe(200);
    const parsed = new URL(admin.body.data.url);
    const content = await request(app).get(`${parsed.pathname}${parsed.search}`);
    expect(content.status).toBe(200);
    expect(Buffer.from(content.body).equals(PNG_BYTES)).toBe(true);

    const audits = mock.getRows('admin_audit_logs');
    expect(
      audits.some(
        (row) => row.action === 'provider.document_downloaded' && row.actor_role === 'admin',
      ),
    ).toBe(true);
  });

  it('rejects tampered and expired signed local URLs', async () => {
    const doc = await createDoc();
    const owner = await request(app)
      .get(`/api/v1/providers/me/verification/documents/${doc.id}/download`)
      .set('Authorization', 'Bearer provider-token');
    const url = new URL(owner.body.data.url);

    const tampered = new URL(url);
    const signature = tampered.searchParams.get('signature') ?? '';
    const flipped = (signature.startsWith('a') ? 'b' : 'a') + signature.slice(1);
    tampered.searchParams.set('signature', flipped);
    const tamperedRes = await request(app).get(`${tampered.pathname}${tampered.search}`);
    expect(tamperedRes.status).toBe(400);

    const expired = new URL(url);
    expired.searchParams.set('expires', String(Math.floor(Date.now() / 1000) - 5));
    const expiredRes = await request(app).get(`${expired.pathname}${expired.search}`);
    expect(expiredRes.status).toBe(400);
  });
});

describe('replacement and deletion', () => {
  async function createDoc(token = 'provider-token') {
    const res = await uploadDocument(token);
    expect(res.status).toBe(201);
    return res.body.data.document as { id: string; file_path: string };
  }

  it('replaces an owned pending document and removes the superseded object', async () => {
    const doc = await createDoc();
    removeSpy.mockClear();

    const crossProvider = await request(app)
      .put(`/api/v1/providers/me/verification/documents/${doc.id}?documentType=passport`)
      .set('Authorization', 'Bearer provider2-token')
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES_V2);
    expect(crossProvider.status).toBe(404);

    const replaced = await request(app)
      .put(
        `/api/v1/providers/me/verification/documents/${doc.id}?documentType=passport&fileName=passeport.png`,
      )
      .set('Authorization', 'Bearer provider-token')
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES_V2);
    expect(replaced.status).toBe(200);
    const updated = replaced.body.data.document;
    expect(updated.id).toBe(doc.id);
    expect(updated.document_type).toBe('passport');
    expect(updated.file_path).not.toBe(doc.file_path);
    expect(updated.file_name).toBe('passeport.png');
    expect(updated.mime_type).toBe('image/png');
    
    expect(removeSpy).toHaveBeenCalledWith(doc.file_path);
    
    const oldPath = path.join(storageDir, doc.file_path);
    const newPath = path.join(storageDir, updated.file_path);
    expect(fsSync.existsSync(oldPath)).toBe(false);
    expect(fsSync.existsSync(newPath)).toBe(true);

    const owner = await request(app)
      .get(`/api/v1/providers/me/verification/documents/${doc.id}/download`)
      .set('Authorization', 'Bearer provider-token');
    const url = new URL(owner.body.data.url);
    const content = await request(app).get(`${url.pathname}${url.search}`);
    expect(Buffer.from(content.body).equals(PNG_BYTES_V2)).toBe(true);

    const audits = mock.getRows('admin_audit_logs');
    expect(audits.some((row) => row.action === 'provider.document_replaced')).toBe(true);
  });

  it('deletes an owned pending document and its private object', async () => {
    const doc = await createDoc();

    const crossProvider = await request(app)
      .delete(`/api/v1/providers/me/verification/documents/${doc.id}`)
      .set('Authorization', 'Bearer provider2-token');
    expect(crossProvider.status).toBe(404);

    const ownerLink = await request(app)
      .get(`/api/v1/providers/me/verification/documents/${doc.id}/download`)
      .set('Authorization', 'Bearer provider-token');
    const url = new URL(ownerLink.body.data.url);

    const deleted = await request(app)
      .delete(`/api/v1/providers/me/verification/documents/${doc.id}`)
      .set('Authorization', 'Bearer provider-token');
    expect(deleted.status).toBe(204);
    expect(mock.getRows('provider_verification_documents')).toHaveLength(0);
    expect(fsSync.existsSync(path.join(storageDir, doc.file_path))).toBe(false);

    const staleDownload = await request(app).get(`${url.pathname}${url.search}`);
    expect(staleDownload.status).toBe(404);

    const audits = mock.getRows('admin_audit_logs');
    expect(audits.some((row) => row.action === 'provider.document_deleted')).toBe(true);
  });

  it('does not allow replacing or deleting an approved document', async () => {
    const doc = await createDoc();
    const row = mock.getRows('provider_verification_documents')[0]!;
    row.status = 'approved';

    const replace = await request(app)
      .put(`/api/v1/providers/me/verification/documents/${doc.id}?documentType=passport`)
      .set('Authorization', 'Bearer provider-token')
      .set('Content-Type', 'image/png')
      .send(PNG_BYTES);
    expect(replace.status).toBe(409);

    const remove = await request(app)
      .delete(`/api/v1/providers/me/verification/documents/${doc.id}`)
      .set('Authorization', 'Bearer provider-token');
    expect(remove.status).toBe(409);
    expect(mock.getRows('provider_verification_documents')).toHaveLength(1);
    expect(fsSync.existsSync(path.join(storageDir, doc.file_path))).toBe(true);
  });
});
