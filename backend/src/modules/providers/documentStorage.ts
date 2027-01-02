/**
 * Private provider verification document storage.
 *
 * Two drivers share one interface:
 *  - `supabase`: writes to the private Supabase Storage bucket provisioned by
 *    migration 0014. Objects are only reachable through short-lived signed
 *    URLs generated after backend authorization. No public URL is ever built.
 *  - `local`: filesystem driver used for local development and the isolated
 *    E2E suite. It is refused when NODE_ENV=production. Files live under a
 *    private directory and downloads use HMAC-signed, expiring URLs served by
 *    the backend.
 *
 * User-supplied paths are never trusted: callers always generate object paths
 * with `buildVerificationObjectPath`, and uploads are validated by magic
 * bytes, allowlisted MIME type and maximum size before any write.
 */

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { config } from '../../config/index.js';
import { logger } from '../../shared/logger.js';
import {
  NotFoundError,
  PayloadTooLargeError,
  ServiceUnavailableError,
  UnsupportedMediaTypeError,
  ValidationError,
} from '../../shared/errors.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';

export interface VerificationMimeType {
  extension: 'jpg' | 'png' | 'webp' | 'pdf';
}

export const ALLOWED_VERIFICATION_MIME_TYPES: Record<string, VerificationMimeType> = {
  'image/jpeg': { extension: 'jpg' },
  'image/png': { extension: 'png' },
  'image/webp': { extension: 'webp' },
  'application/pdf': { extension: 'pdf' },
};

export const ALLOWED_VERIFICATION_MIME_LIST = Object.keys(ALLOWED_VERIFICATION_MIME_TYPES);

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

export interface ValidatedUpload {
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksumSha256: string;
}

function hasMagic(data: Buffer, mimeType: string): boolean {
  switch (mimeType) {
    case 'image/jpeg':
      return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
    case 'image/png':
      return (
        data.length >= 8 &&
        data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    case 'image/webp':
      return (
        data.length >= 12 &&
        data.subarray(0, 4).toString('ascii') === 'RIFF' &&
        data.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return data.length >= 5 && data.subarray(0, 5).toString('ascii') === '%PDF-';
    default:
      return false;
  }
}

export function normalizeMimeType(raw: string | undefined): string {
  return (raw ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

export function validateVerificationUpload(input: {
  mimeType: string | undefined;
  data: unknown;
  maxBytes?: number;
}): ValidatedUpload {
  const mimeType = normalizeMimeType(input.mimeType);
  if (!ALLOWED_VERIFICATION_MIME_TYPES[mimeType]) {
    throw new UnsupportedMediaTypeError(
      'Format de document non pris en charge (JPEG, PNG, WebP ou PDF uniquement)',
    );
  }
  if (!Buffer.isBuffer(input.data)) {
    throw new ValidationError('Le contenu binaire du document est requis');
  }
  const maxBytes = input.maxBytes ?? config.storage.verificationDocMaxBytes;
  if (input.data.length === 0) {
    throw new ValidationError('Le document est vide');
  }
  if (input.data.length > maxBytes) {
    throw new PayloadTooLargeError(
      `Le document dépasse la taille maximale autorisée (${Math.floor(maxBytes / (1024 * 1024))} Mo)`,
    );
  }
  if (!hasMagic(input.data, mimeType)) {
    throw new ValidationError('Le contenu du fichier ne correspond pas au format déclaré');
  }
  return {
    mimeType,
    extension: ALLOWED_VERIFICATION_MIME_TYPES[mimeType]!.extension,
    sizeBytes: input.data.length,
    checksumSha256: createHash('sha256').update(input.data).digest('hex'),
  };
}

/** Safe display name only — never used to build storage paths. */
export function sanitizeFileName(rawName: string | undefined, extension: string): string {
  const fallback = `document.${extension}`;
  if (!rawName) return fallback;
  const base = rawName.replace(/\\/g, '/').split('/').pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/^\.+/, '').trim();
  if (!cleaned) return fallback;
  return cleaned.length > 120 ? cleaned.slice(0, 120) : cleaned;
}

export function buildVerificationObjectPath(providerId: string, extension: string): string {
  if (!/^[a-f0-9-]{36}$/i.test(providerId)) {
    throw new ValidationError('Identifiant prestataire invalide');
  }
  if (!/^[a-z0-9]{2,5}$/.test(extension)) {
    throw new ValidationError('Extension de document invalide');
  }
  return `providers/${providerId}/verification/${randomUUID()}.${extension}`;
}

const OBJECT_PATH_PATTERN = /^providers\/[a-f0-9-]{36}\/verification\/[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/i;

export function isSafeVerificationObjectPath(objectPath: string): boolean {
  return OBJECT_PATH_PATTERN.test(objectPath);
}

export interface SignedDocumentUrl {
  url: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export interface VerificationDocumentStorage {
  readonly driver: 'supabase' | 'local';
  upload(objectPath: string, data: Buffer, mimeType: string): Promise<void>;
  createSignedUrl(objectPath: string, ttlSeconds: number): Promise<SignedDocumentUrl>;
  remove(objectPath: string): Promise<void>;
}

function storageUnavailable(error: unknown, operation: string): ServiceUnavailableError {
  logger.error(
    {
      operation,
      errorName: error instanceof Error ? error.name : 'StorageError',
    },
    'Verification document storage operation failed',
  );
  return new ServiceUnavailableError(
    'Stockage documentaire temporairement indisponible',
    'STORAGE_UNAVAILABLE',
  );
}

// ---------------------------------------------------------------------------
// Supabase Storage driver (production)
// ---------------------------------------------------------------------------

export class SupabaseVerificationStorage implements VerificationDocumentStorage {
  readonly driver = 'supabase' as const;

  constructor(
    private readonly bucket: string = config.storage.verificationDocs,
    private readonly clientFactory: typeof getSupabaseAdmin = getSupabaseAdmin,
  ) {}

  private bucketApi() {
    try {
      return this.clientFactory().storage.from(this.bucket);
    } catch (error) {
      throw storageUnavailable(error, 'client');
    }
  }

  async upload(objectPath: string, data: Buffer, mimeType: string): Promise<void> {
    if (!isSafeVerificationObjectPath(objectPath)) {
      throw new ValidationError('Chemin de stockage invalide');
    }
    try {
      const { error } = await this.bucketApi().upload(objectPath, data, {
        contentType: mimeType,
        upsert: false,
        cacheControl: 'private, max-age=0',
      });
      if (error) throw error;
    } catch (error) {
      throw storageUnavailable(error, 'upload');
    }
  }

  async createSignedUrl(objectPath: string, ttlSeconds: number): Promise<SignedDocumentUrl> {
    if (!isSafeVerificationObjectPath(objectPath)) {
      throw new ValidationError('Chemin de stockage invalide');
    }
    try {
      const { data, error } = await this.bucketApi().createSignedUrl(objectPath, ttlSeconds);
      if (error || !data?.signedUrl) {
        if (error && /not found/i.test(error.message ?? '')) {
          throw new NotFoundError('Document');
        }
        throw error ?? new Error('Missing signed URL');
      }
      const expires = new Date(Date.now() + ttlSeconds * 1000).toISOString();
      return { url: data.signedUrl, expiresAt: expires, expiresInSeconds: ttlSeconds };
    } catch (error) {
      if (error instanceof NotFoundError) throw error;
      throw storageUnavailable(error, 'sign');
    }
  }

  async remove(objectPath: string): Promise<void> {
    if (!isSafeVerificationObjectPath(objectPath)) {
      throw new ValidationError('Chemin de stockage invalide');
    }
    try {
      const { error } = await this.bucketApi().remove([objectPath]);
      if (error) throw error;
    } catch (error) {
      throw storageUnavailable(error, 'remove');
    }
  }
}

// ---------------------------------------------------------------------------
// Local filesystem driver (development / E2E only)
// ---------------------------------------------------------------------------

let ephemeralSigningSecret: string | null = null;

function resolveLocalRoot(rootDir?: string): string {
  return path.resolve(rootDir ?? config.storage.localDir ?? '.natch-local-storage');
}

function futureSigningSecret(): string {
  const configured = config.storage.verificationSigningSecret;
  if (configured) return configured;
  if (!ephemeralSigningSecret) {
    ephemeralSigningSecret = randomBytes(32).toString('hex');
  }
  return ephemeralSigningSecret;
}

export function signLocalObjectPath(pathValue: string, expires: number, secret: string): string {
  return createHmac('sha256', secret)
    .update(`${pathValue}\n${expires}`)
    .digest('hex');
}

export class LocalVerificationStorage implements VerificationDocumentStorage {
  readonly driver = 'local' as const;
  private readonly rootDir: string;
  private readonly signingSecret: string;
  private readonly apiBaseUrl: string;

  constructor(
    rootDir?: string,
    signingSecret?: string,
    apiBaseUrl: string = config.apiUrl,
  ) {
    if (config.isProduction) {
      throw new Error('Local verification storage is forbidden in production');
    }
    this.rootDir = resolveLocalRoot(rootDir);
    this.signingSecret = signingSecret ?? futureSigningSecret();
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
  }

  private resolveObjectPath(objectPath: string): string {
    if (!isSafeVerificationObjectPath(objectPath)) {
      throw new ValidationError('Chemin de stockage invalide');
    }
    const resolved = path.resolve(this.rootDir, objectPath);
    if (!resolved.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new ValidationError('Chemin de stockage invalide');
    }
    return resolved;
  }

  async upload(objectPath: string, data: Buffer, _mimeType: string): Promise<void> {
    const target = this.resolveObjectPath(objectPath);
    try {
      await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
      await fs.writeFile(target, data, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      throw storageUnavailable(error, 'upload');
    }
  }

  async createSignedUrl(objectPath: string, ttlSeconds: number): Promise<SignedDocumentUrl> {
    this.resolveObjectPath(objectPath);
    try {
      await fs.access(this.resolveObjectPath(objectPath));
    } catch {
      throw new NotFoundError('Document');
    }
    const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
    const signature = signLocalObjectPath(objectPath, expires, this.signingSecret);
    const params = new URLSearchParams({
      path: objectPath,
      expires: String(expires),
      signature,
    });
    return {
      url: `${this.apiBaseUrl}/api/v1/storage/verification-documents/content?${params.toString()}`,
      expiresAt: new Date(expires * 1000).toISOString(),
      expiresInSeconds: ttlSeconds,
    };
  }

  async remove(objectPath: string): Promise<void> {
    const target = this.resolveObjectPath(objectPath);
    try {
      await fs.unlink(target);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT') {
        throw storageUnavailable(error, 'remove');
      }
    }
  }
}

export interface LocalSignedFile {
  data: Buffer;
  mimeType: string;
  fileName: string;
}

export async function readLocalSignedDocument(
  options: {
    objectPath: string;
    expires: string;
    signature: string;
  },
  rootDir?: string,
  secret?: string,
): Promise<LocalSignedFile> {
  if (config.storage.driver !== 'local' && !rootDir) {
    throw new NotFoundError('Document');
  }
  if (!isSafeVerificationObjectPath(options.objectPath)) {
    throw new ValidationError('Chemin de stockage invalide');
  }
  const expires = Number(options.expires);
  if (!Number.isInteger(expires) || expires <= Math.floor(Date.now() / 1000)) {
    throw new ValidationError('Lien de téléchargement expiré');
  }
  const signingSecret = secret ?? futureSigningSecret();
  const expected = Buffer.from(
    signLocalObjectPath(options.objectPath, expires, signingSecret),
    'hex',
  );
  const provided = /^[a-f0-9]{64}$/i.test(options.signature)
    ? Buffer.from(options.signature, 'hex')
    : Buffer.alloc(0);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    throw new ValidationError('Signature de téléchargement invalide');
  }

  const root = resolveLocalRoot(rootDir);
  const resolved = path.resolve(root, options.objectPath);
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new ValidationError('Chemin de stockage invalide');
  }
  let data: Buffer;
  try {
    data = await fs.readFile(resolved);
  } catch {
    throw new NotFoundError('Document');
  }
  const extension = options.objectPath.split('.').pop()?.toLowerCase() ?? '';
  return {
    data,
    mimeType: MIME_BY_EXTENSION[extension] ?? 'application/octet-stream',
    fileName: `document.${extension}`,
  };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

let storageInstance: VerificationDocumentStorage | null = null;

export function getVerificationStorage(): VerificationDocumentStorage {
  if (!storageInstance) {
    if (config.storage.driver === 'local') {
      if (config.isProduction) {
        throw new Error('Local verification storage is forbidden in production');
      }
      storageInstance = new LocalVerificationStorage();
    } else {
      storageInstance = new SupabaseVerificationStorage();
    }
  }
  return storageInstance;
}

/** Test hook. Pass null to reset lazy creation. */
export function setVerificationStorageForTests(
  storage: VerificationDocumentStorage | null,
): void {
  storageInstance = storage;
}
