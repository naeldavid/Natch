/**
 * Provider verification documents — server-mediated private storage workflow.
 *
 * Security invariants:
 *  - document bytes are uploaded through the backend; the client never supplies
 *    a storage path;
 *  - MIME type is checked against allowlist + magic bytes, size is bounded, and
 *    the object path is generated server-side under the provider's directory;
 *  - downloads always go through a short-lived signed URL created only after
 *    ownership/admin authorization;
 *  - uploads, replacements, deletions and downloads are recorded in the
 *    immutable admin_audit_logs table (without document contents).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../types/database.js';
import { config } from '../../config/index.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { logger } from '../../shared/logger.js';
import { sendAlertInBackground } from '../../shared/alerting.js';
import { writeAuditLog } from '../admin/audit.js';
import {
  buildVerificationObjectPath,
  getVerificationStorage,
  sanitizeFileName,
  validateVerificationUpload,
  type SignedDocumentUrl,
  type VerificationDocumentStorage,
} from './documentStorage.js';

type AdminClient = SupabaseClient<Database>;

export type VerificationDocumentType =
  | 'national_id'
  | 'passport'
  | 'business_permit'
  | 'certificate'
  | 'other';

export interface BinaryVerificationDocumentInput {
  documentType: VerificationDocumentType;
  fileName?: string;
  mimeType: string | undefined;
  data: unknown;
}

interface ProviderRef {
  id: string;
  verification_status: string;
}

const DOCUMENT_SELECT =
  'id, provider_id, document_type, file_path, file_name, mime_type, file_size_bytes, checksum_sha256, status, review_note, reviewed_at, created_at';

async function requireProvider(supabase: AdminClient, userId: string): Promise<ProviderRef> {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id, verification_status')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }
  return profile as ProviderRef;
}

async function requireMutableProvider(supabase: AdminClient, userId: string): Promise<ProviderRef> {
  const profile = await requireProvider(supabase, userId);
  if (profile.verification_status === 'verified') {
    throw new ConflictError('Vous êtes déjà vérifié');
  }
  return profile;
}

export async function createVerificationDocument(
  supabase: AdminClient,
  userId: string,
  input: BinaryVerificationDocumentInput,
  options: { storage?: VerificationDocumentStorage } = {},
) {
  const profile = await requireMutableProvider(supabase, userId);

  const validated = validateVerificationUpload({
    mimeType: input.mimeType,
    data: input.data,
    maxBytes: config.storage.verificationDocMaxBytes,
  });
  const storage = options.storage ?? getVerificationStorage();
  const objectPath = buildVerificationObjectPath(profile.id, validated.extension);
  const fileName = sanitizeFileName(input.fileName, validated.extension);

  await storage.upload(objectPath, input.data as Buffer, validated.mimeType);

  const { data, error } = await supabase
    .from('provider_verification_documents')
    .insert({
      provider_id: profile.id,
      document_type: input.documentType,
      file_path: objectPath,
      file_name: fileName,
      mime_type: validated.mimeType,
      file_size_bytes: validated.sizeBytes,
      checksum_sha256: validated.checksumSha256,
      status: 'pending',
    })
    .select(DOCUMENT_SELECT)
    .single();

  if (error || !data) {
    try {
      await storage.remove(objectPath);
    } catch (cleanupError) {
      logger.error(
        {
          providerId: profile.id,
          errorName: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        },
        'Failed to clean up orphaned verification document upload',
      );
      sendAlertInBackground({
        key: 'verification-doc-cleanup',
        severity: 'critical',
        title: 'Orphaned verification document upload',
        message: 'A database failure left a private object that could not be removed.',
        context: { providerId: profile.id },
      });
    }
    throw new ValidationError("Échec de l'ajout du document");
  }

  await writeAuditLog(supabase, {
    actorId: userId,
    actorRole: 'provider',
    action: 'provider.document_uploaded',
    resourceType: 'provider_verification_document',
    resourceId: data.id,
    afterValues: {
      provider_id: profile.id,
      document_type: input.documentType,
      file_name: fileName,
      mime_type: validated.mimeType,
      file_size_bytes: validated.sizeBytes,
      file_path: objectPath,
    },
  });

  return data;
}

export async function replaceVerificationDocument(
  supabase: AdminClient,
  userId: string,
  documentId: string,
  input: BinaryVerificationDocumentInput,
  options: { storage?: VerificationDocumentStorage } = {},
) {
  const profile = await requireMutableProvider(supabase, userId);

  const { data: existing } = await supabase
    .from('provider_verification_documents')
    .select('id, provider_id, status, document_type, file_path, file_name, mime_type, file_size_bytes')
    .eq('id', documentId)
    .eq('provider_id', profile.id)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError('Document', documentId);
  }
  if (existing.status === 'approved') {
    throw new ConflictError('Un document approuvé ne peut pas être remplacé');
  }

  const validated = validateVerificationUpload({
    mimeType: input.mimeType,
    data: input.data,
    maxBytes: config.storage.verificationDocMaxBytes,
  });
  const storage = options.storage ?? getVerificationStorage();
  const newPath = buildVerificationObjectPath(profile.id, validated.extension);
  const fileName = sanitizeFileName(input.fileName, validated.extension);

  await storage.upload(newPath, input.data as Buffer, validated.mimeType);

  const { data: updated, error } = await supabase
    .from('provider_verification_documents')
    .update({
      document_type: input.documentType,
      file_path: newPath,
      file_name: fileName,
      mime_type: validated.mimeType,
      file_size_bytes: validated.sizeBytes,
      checksum_sha256: validated.checksumSha256,
      status: 'pending',
      reviewed_at: null,
      reviewed_by: null,
      review_note: null,
    })
    .eq('id', documentId)
    .eq('provider_id', profile.id)
    .in('status', ['pending', 'rejected'])
    .select(DOCUMENT_SELECT)
    .single();

  if (error || !updated) {
    try {
      await storage.remove(newPath);
    } catch (cleanupError) {
      logger.error(
        {
          providerId: profile.id,
          documentId,
          errorName: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        },
        'Failed to clean up orphaned replacement upload',
      );
    }
    throw new ConflictError('Ce document a été modifié et ne peut plus être remplacé');
  }

  await writeAuditLog(supabase, {
    actorId: userId,
    actorRole: 'provider',
    action: 'provider.document_replaced',
    resourceType: 'provider_verification_document',
    resourceId: documentId,
    beforeValues: {
      provider_id: profile.id,
      document_type: existing.document_type,
      file_path: existing.file_path,
      file_name: existing.file_name,
      mime_type: existing.mime_type,
      file_size_bytes: existing.file_size_bytes,
    },
    afterValues: {
      provider_id: profile.id,
      document_type: input.documentType,
      file_path: newPath,
      file_name: fileName,
      mime_type: validated.mimeType,
      file_size_bytes: validated.sizeBytes,
    },
  });

  // Old object is removed only after the new row is durable. If cleanup
  // fails, the private orphan is reported for operator removal without
  // rolling back a successful replacement.
  if (existing.file_path && existing.file_path !== newPath) {
    try {
      await storage.remove(existing.file_path);
    } catch (cleanupError) {
      logger.error(
        {
          providerId: profile.id,
          documentId,
          errorName: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        },
        'Failed to remove replaced verification document object',
      );
      sendAlertInBackground({
        key: 'verification-doc-replace-cleanup',
        severity: 'warning',
        title: 'Replaced verification document not removed',
        message: 'A private superseded object remains in storage and needs operator cleanup.',
        context: { providerId: profile.id, documentId },
      });
    }
  }

  return updated;
}

export async function deleteVerificationDocument(
  supabase: AdminClient,
  userId: string,
  documentId: string,
  options: { storage?: VerificationDocumentStorage } = {},
): Promise<void> {
  const profile = await requireMutableProvider(supabase, userId);

  const { data: existing } = await supabase
    .from('provider_verification_documents')
    .select('id, provider_id, status, file_path')
    .eq('id', documentId)
    .eq('provider_id', profile.id)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError('Document', documentId);
  }
  if (existing.status === 'approved') {
    throw new ConflictError('Un document approuvé ne peut pas être supprimé');
  }

  const { data: deleted, error } = await supabase
    .from('provider_verification_documents')
    .delete()
    .eq('id', documentId)
    .eq('provider_id', profile.id)
    .in('status', ['pending', 'rejected'])
    .select('id');

  if (error || !deleted || deleted.length === 0) {
    throw new ConflictError('Ce document a été modifié et ne peut plus être supprimé');
  }

  const storage = options.storage ?? getVerificationStorage();
  try {
    await storage.remove(existing.file_path);
  } catch (cleanupError) {
    // The metadata row is gone; an unreferenced private object is reported
    // for operator cleanup instead of resurrecting a deleted row.
    logger.error(
      {
        providerId: profile.id,
        documentId,
        errorName: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
      },
      'Failed to remove deleted verification document object',
    );
    sendAlertInBackground({
      key: 'verification-doc-delete-cleanup',
      severity: 'warning',
      title: 'Deleted verification document not removed from storage',
      message: 'A private superseded object remains in storage and needs operator cleanup.',
      context: { providerId: profile.id, documentId },
    });
  }

  await writeAuditLog(supabase, {
    actorId: userId,
    actorRole: 'provider',
    action: 'provider.document_deleted',
    resourceType: 'provider_verification_document',
    resourceId: documentId,
    beforeValues: {
      provider_id: profile.id,
      file_path: existing.file_path,
      status: existing.status,
    },
  });
}

export interface DocumentDownloadLink extends SignedDocumentUrl {
  documentId: string;
  fileName: string;
  mimeType: string;
}

async function createDownloadLink(
  document: {
    id: string;
    file_path: string;
    file_name: string;
    mime_type: string;
  },
  storage: VerificationDocumentStorage,
  ttlSeconds = config.storage.verificationDocUrlTtlSeconds,
): Promise<DocumentDownloadLink> {
  const signed = await storage.createSignedUrl(document.file_path, ttlSeconds);
  return {
    documentId: document.id,
    fileName: document.file_name,
    mimeType: document.mime_type,
    ...signed,
  };
}

export async function getMyDocumentDownloadUrl(
  supabase: AdminClient,
  userId: string,
  documentId: string,
  options: { storage?: VerificationDocumentStorage; ttlSeconds?: number } = {},
): Promise<DocumentDownloadLink> {
  const profile = await requireProvider(supabase, userId);
  const { data: document } = await supabase
    .from('provider_verification_documents')
    .select('id, file_path, file_name, mime_type')
    .eq('id', documentId)
    .eq('provider_id', profile.id)
    .maybeSingle();

  if (!document) {
    throw new NotFoundError('Document', documentId);
  }

  const storage = options.storage ?? getVerificationStorage();
  const link = await createDownloadLink(document, storage, options.ttlSeconds);

  await writeAuditLog(supabase, {
    actorId: userId,
    actorRole: 'provider',
    action: 'provider.document_downloaded',
    resourceType: 'provider_verification_document',
    resourceId: documentId,
    afterValues: { provider_id: profile.id },
  });

  return link;
}

export async function getAdminDocumentDownloadUrl(
  supabase: AdminClient,
  actorId: string,
  providerId: string,
  documentId: string,
  requestContext: { ip?: string; userAgent?: string } = {},
  options: { storage?: VerificationDocumentStorage; ttlSeconds?: number } = {},
): Promise<DocumentDownloadLink> {
  const { data: document } = await supabase
    .from('provider_verification_documents')
    .select('id, provider_id, file_path, file_name, mime_type')
    .eq('id', documentId)
    .eq('provider_id', providerId)
    .maybeSingle();

  if (!document) {
    throw new NotFoundError('Document', documentId);
  }

  const storage = options.storage ?? getVerificationStorage();
  const link = await createDownloadLink(document, storage, options.ttlSeconds);

  await writeAuditLog(supabase, {
    actorId,
    actorRole: 'admin',
    action: 'provider.document_downloaded',
    resourceType: 'provider_verification_document',
    resourceId: documentId,
    afterValues: { provider_id: providerId } satisfies Json,
    ipAddress: requestContext.ip ?? null,
    userAgent: requestContext.userAgent ?? null,
  });

  return link;
}
