-- Migration 0014: Private provider verification document storage
--
-- Provider verification documents (ID cards, business permits, ...) are
-- sensitive identity documents. They are uploaded exclusively through the
-- backend (service role) into a PRIVATE Supabase Storage bucket and can only
-- be retrieved through short-lived signed URLs created after ownership or
-- admin authorization.
--
-- This migration:
--   1. adds a checksum column used for integrity/audit metadata;
--   2. provisions the private `verification-documents` bucket with size and
--      MIME restrictions (when the Supabase `storage` schema exists);
--   3. keeps storage.objects RLS enabled and creates NO client policies for
--      the bucket, so anon/authenticated roles cannot read or write objects
--      directly. The backend service role bypasses RLS.
--
-- Plain PostgreSQL test environments do not have the `storage` schema; the
-- storage provisioning block is guarded so local migration tests and fresh
-- database creation still succeed. On Supabase the bucket is created/updated
-- idempotently.

alter table public.provider_verification_documents
  add column if not exists checksum_sha256 text;

alter table public.provider_verification_documents
  drop constraint if exists provider_verification_documents_checksum_format;

alter table public.provider_verification_documents
  add constraint provider_verification_documents_checksum_format
  check (checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$');

comment on column public.provider_verification_documents.checksum_sha256 is
  'SHA-256 of the uploaded private object (hex). Legacy metadata-only rows may be null.';

comment on table public.provider_verification_documents is
  'Private verification documents. file_path is a server-generated object path in the private verification-documents storage bucket; there is no public URL.';

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'verification-documents',
      'verification-documents',
      false,
      10485760,
      array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
    )
    on conflict (id) do update
      set name = excluded.name,
          public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;

  if to_regclass('storage.objects') is not null then
    -- RLS is enabled and no permissive policy is created for this bucket.
    -- Client-side uploads/downloads are therefore denied; only the backend
    -- service role (which bypasses RLS) manages objects.
    alter table storage.objects enable row level security;
  end if;
end
$$;
