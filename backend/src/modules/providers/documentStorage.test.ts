import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../../config/index.js';
import {
  LocalVerificationStorage,
  SupabaseVerificationStorage,
  buildVerificationObjectPath,
  getVerificationStorage,
  isSafeVerificationObjectPath,
  readLocalSignedDocument,
  sanitizeFileName,
  setVerificationStorageForTests,
  signLocalObjectPath,
  validateVerificationUpload,
} from './documentStorage.js';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('test-image-bytes'),
]);
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('test-jpeg'),
]);
const PDF = Buffer.from('%PDF-1.7\nminimal');
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0, 0, 0]),
  Buffer.from('WEBP'),
  Buffer.from('vp8 '),
]);

function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'natch-storage-unit-'));
}

afterEach(() => {
  setVerificationStorageForTests(null);
  vi.restoreAllMocks();
});

describe('verification upload validation', () => {
  it('accepts allowlisted MIME types with matching magic bytes and computes checksum', () => {
    for (const [mimeType, data, ext] of [
      ['image/png', PNG, 'png'],
      ['image/jpeg', JPEG, 'jpg'],
      ['image/webp', WEBP, 'webp'],
      ['application/pdf', PDF, 'pdf'],
      ['application/pdf; charset=binary', PDF, 'pdf'],
    ] as const) {
      const validated = validateVerificationUpload({ mimeType, data });
      expect(validated).toMatchObject({
        mimeType: mimeType.split(';')[0],
        extension: ext,
        sizeBytes: data.length,
      });
      expect(validated.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it('rejects non-allowlisted MIME types', () => {
    expect(() =>
      validateVerificationUpload({ mimeType: 'text/html', data: Buffer.from('<html>') }),
    ).toThrow(/pris en charge/i);
    expect(() =>
      validateVerificationUpload({ mimeType: 'image/svg+xml', data: Buffer.from('<svg/>') }),
    ).toThrow(/pris en charge/i);
  });

  it('rejects fake magic bytes, empty content and non-buffer content', () => {
    expect(() =>
      validateVerificationUpload({ mimeType: 'image/png', data: Buffer.from('not a png') }),
    ).toThrow(/ne correspond pas/i);
    expect(() => validateVerificationUpload({ mimeType: 'image/png', data: Buffer.alloc(0) })).toThrow(
      /vide/i,
    );
    expect(() =>
      validateVerificationUpload({ mimeType: 'image/png', data: { fake: true } }),
    ).toThrow(/binaire/i);
  });

  it('rejects documents over the configured maximum size', () => {
    const oversize = Buffer.concat([PNG, Buffer.alloc(1024)]);
    expect(() =>
      validateVerificationUpload({ mimeType: 'image/png', data: oversize, maxBytes: 512 }),
    ).toThrow(/taille maximale/i);
  });
});

describe('safe names and object paths', () => {
  it('generates server-side UUID paths under the provider prefix', () => {
    const providerId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const objectPath = buildVerificationObjectPath(providerId, 'png');
    expect(objectPath).toMatch(
      /^providers\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\/verification\/[0-9a-f-]{36}\.png$/,
    );
    expect(isSafeVerificationObjectPath(objectPath)).toBe(true);
    expect(isSafeVerificationObjectPath(`providers/${providerId}/verification/../../secret.png`)).toBe(
      false,
    );
    expect(isSafeVerificationObjectPath('e2e/run/cni.png')).toBe(false);
  });

  it('sanitizes display file names and strips path segments/control characters', () => {
    expect(sanitizeFileName('../../etc/passwd.png', 'png')).toBe('passwd.png');
    expect(sanitizeFileName('CNI\u0000<>:"|?*.jpg', 'jpg')).toBe('CNI.jpg');
    expect(sanitizeFileName(undefined, 'pdf')).toBe('document.pdf');
    expect(sanitizeFileName('...', 'png')).toBe('document.png');
  });
});

describe('local private storage driver', () => {
  it('stores objects privately and produces expiring signed URLs', async () => {
    const dir = tempDir();
    const storage = new LocalVerificationStorage(dir, 's'.repeat(32), 'http://localhost:3000');
    const objectPath = buildVerificationObjectPath(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'png',
    );
    await storage.upload(objectPath, PNG, 'image/png');

    const onDisk = path.join(dir, objectPath);
    expect(fs.existsSync(onDisk)).toBe(true);
    expect(fs.statSync(onDisk).mode & 0o777).toBe(0o600);

    const signed = await storage.createSignedUrl(objectPath, 60);
    const url = new URL(signed.url);
    expect(`${url.origin}${url.pathname}`).toBe(
      'http://localhost:3000/api/v1/storage/verification-documents/content',
    );
    const read = await readLocalSignedDocument(
      {
        objectPath,
        expires: url.searchParams.get('expires')!,
        signature: url.searchParams.get('signature')!,
      },
      dir,
      's'.repeat(32),
    );
    expect(read.data.equals(PNG)).toBe(true);
    expect(read.mimeType).toBe('image/png');

    await storage.remove(objectPath);
    expect(fs.existsSync(onDisk)).toBe(false);
  });

  it('rejects tampered, expired and path-traversal download parameters', async () => {
    const dir = tempDir();
    const secret = 't'.repeat(32);
    const objectPath = buildVerificationObjectPath(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'png',
    );
    const storage = new LocalVerificationStorage(dir, secret);
    await storage.upload(objectPath, PNG, 'image/png');
    const expires = Math.floor(Date.now() / 1000) + 60;
    const signature = signLocalObjectPath(objectPath, expires, secret);

    await expect(
      readLocalSignedDocument(
        { objectPath, expires: String(expires), signature: '0'.repeat(64) },
        dir,
        secret,
      ),
    ).rejects.toThrow(/Signature/i);

    await expect(
      readLocalSignedDocument(
        { objectPath, expires: String(expires), signature },
        dir,
        'x'.repeat(32),
      ),
    ).rejects.toThrow(/Signature/i);

    const past = Math.floor(Date.now() / 1000) - 10;
    await expect(
      readLocalSignedDocument(
        {
          objectPath,
          expires: String(past),
          signature: signLocalObjectPath(objectPath, past, secret),
        },
        dir,
        secret,
      ),
    ).rejects.toThrow(/expiré/i);

    await expect(
      readLocalSignedDocument(
        { objectPath: '../outside.png', expires: String(expires), signature },
        dir,
        secret,
      ),
    ).rejects.toThrow(/Chemin/i);
  });

  it('refuses local driver in production via constructor and factory', () => {
    const prodConfig = config as unknown as { isProduction: boolean };
    const prev = prodConfig.isProduction;
    prodConfig.isProduction = true;
    try {
      expect(() => new LocalVerificationStorage(tempDir(), 'x'.repeat(32))).toThrow(/production/i);
      expect(() => getVerificationStorage()).toThrow(/production/i);
    } finally {
      prodConfig.isProduction = prev;
      setVerificationStorageForTests(null);
    }
  });
});

describe('Supabase Storage driver', () => {
  function fakeClient(bucket: {
    upload?: ReturnType<typeof vi.fn>;
    createSignedUrl?: ReturnType<typeof vi.fn>;
    remove?: ReturnType<typeof vi.fn>;
  }) {
    const from = vi.fn(() => bucket);
    const factory = vi.fn(() => ({ storage: { from } })) as never;
    return { factory, from, bucket };
  }

  it('uploads privately, creates signed URLs and removes objects', async () => {
    const upload = vi.fn(async () => ({ data: { path: 'x' }, error: null }));
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: 'https://example.test/signed?token=abc' },
      error: null,
    }));
    const remove = vi.fn(async () => ({ data: [], error: null }));
    const { factory, from } = fakeClient({ upload, createSignedUrl, remove });
    const storage = new SupabaseVerificationStorage('verification-documents', factory);
    const objectPath = buildVerificationObjectPath(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'pdf',
    );

    await storage.upload(objectPath, PDF, 'application/pdf');
    expect(from).toHaveBeenCalledWith('verification-documents');
    expect(upload).toHaveBeenCalledWith(objectPath, PDF, {
      contentType: 'application/pdf',
      upsert: false,
      cacheControl: 'private, max-age=0',
    });

    const signed = await storage.createSignedUrl(objectPath, 120);
    expect(signed.url).toContain('/signed');
    expect(signed.expiresInSeconds).toBe(120);
    expect(new Date(signed.expiresAt).getTime()).toBeGreaterThan(Date.now());

    await storage.remove(objectPath);
    expect(remove).toHaveBeenCalledWith([objectPath]);
  });

  it('maps storage failures to a generic 503 without leaking provider errors', async () => {
    const upload = vi.fn(async () => ({
      data: null,
      error: { message: 'internal bucket name password=secret' },
    }));
    const createSignedUrl = vi.fn(async () => ({
      data: null,
      error: { message: 'Object not found' },
    }));
    const remove = vi.fn(async () => ({ data: null, error: { message: 'boom' } }));
    const { factory } = fakeClient({ upload, createSignedUrl, remove });
    const storage = new SupabaseVerificationStorage('verification-documents', factory);
    const objectPath = buildVerificationObjectPath(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'png',
    );

    await expect(storage.upload(objectPath, PNG, 'image/png')).rejects.toMatchObject({
      statusCode: 503,
      code: 'STORAGE_UNAVAILABLE',
    });
    try {
      await storage.upload(objectPath, PNG, 'image/png');
    } catch (error) {
      expect((error as Error).message).not.toContain('secret');
    }
    await expect(storage.createSignedUrl(objectPath, 60)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(storage.remove(objectPath)).rejects.toMatchObject({
      statusCode: 503,
      code: 'STORAGE_UNAVAILABLE',
    });
  });

  it('rejects unsafe object paths before calling storage', async () => {
    const upload = vi.fn();
    const { factory } = fakeClient({ upload });
    const storage = new SupabaseVerificationStorage('verification-documents', factory);
    await expect(storage.upload('../evil.png', PNG, 'image/png')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(upload).not.toHaveBeenCalled();
  });
});
