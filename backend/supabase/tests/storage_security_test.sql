-- Storage security tests for migration 0014.
--
-- Requires setup_storage_shim.sql to have been applied before migrations.
-- Verifies:
--   * the verification-documents bucket is private and restricts size/MIME;
--   * storage.objects has RLS enabled and no client policy grants access;
--   * checksum column accepts valid SHA-256 hex and rejects malformed values.

\set ON_ERROR_STOP on

do $$
declare
  bucket record;
  rls_enabled boolean;
  policy_count integer;
begin
  select id, name, public, file_size_limit, allowed_mime_types
    into bucket
    from storage.buckets
   where id = 'verification-documents';

  if not found then
    raise exception 'verification-documents bucket was not provisioned';
  end if;
  if bucket.public is not false then
    raise exception 'verification-documents bucket must be private';
  end if;
  if bucket.file_size_limit <> 10485760 then
    raise exception 'unexpected file_size_limit: %', bucket.file_size_limit;
  end if;
  if bucket.allowed_mime_types is null
     or not ('image/png' = any(bucket.allowed_mime_types))
     or not ('application/pdf' = any(bucket.allowed_mime_types))
     or not ('image/jpeg' = any(bucket.allowed_mime_types))
     or not ('image/webp' = any(bucket.allowed_mime_types))
     or array_length(bucket.allowed_mime_types, 1) <> 4 then
    raise exception 'unexpected allowed_mime_types: %', bucket.allowed_mime_types;
  end if;

  select relrowsecurity into rls_enabled
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'storage' and c.relname = 'objects';
  if rls_enabled is not true then
    raise exception 'storage.objects RLS must be enabled';
  end if;

  select count(*) into policy_count
    from pg_policies
   where schemaname = 'storage'
     and tablename = 'objects'
     and (coalesce(qual, '') ilike '%verification-documents%'
          or coalesce(with_check, '') ilike '%verification-documents%');
  if policy_count <> 0 then
    raise exception 'verification-documents must not have client storage policies';
  end if;

  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'provider_verification_documents'
       and column_name = 'checksum_sha256'
  ) then
    raise exception 'checksum_sha256 column is missing';
  end if;

  raise notice 'storage bucket + schema checks passed';
end
$$;

-- Client role must not be able to read or write storage objects directly.
grant usage on schema storage to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;

begin;
set local role authenticated;
do $$
declare
  visible_rows integer;
  blocked boolean := false;
begin
  begin
    select count(*) into visible_rows from storage.objects;
    if visible_rows <> 0 then
      raise exception 'authenticated role can read storage objects';
    end if;
  exception when insufficient_privilege then
    blocked := true;
  end;

  begin
    insert into storage.objects (bucket_id, name)
    values ('verification-documents', 'providers/x/verification/forged.png');
    raise exception 'authenticated role inserted a storage object';
  exception
    when insufficient_privilege then blocked := true;
    when check_violation then blocked := true;
    when sqlstate '42501' then blocked := true;
  end;

  if not blocked then
    raise exception 'authenticated storage access was not blocked by RLS';
  end if;
  raise notice 'storage RLS denies client access';
end
$$;
rollback;

-- Checksum constraint accepts valid SHA-256 and rejects malformed values.
do $$
declare
  user_id uuid := gen_random_uuid();
  provider_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, email) values (user_id, 'storage-test@example.com');
  insert into public.users (id, email, role)
    values (user_id, 'storage-test@example.com', 'provider');

  -- role check may require a profile; insert minimal provider row directly
  insert into public.provider_profiles (id, user_id, business_name)
    values (provider_id, user_id, 'Storage Test Provider');

  insert into public.provider_verification_documents
    (provider_id, document_type, file_path, file_name, mime_type,
     file_size_bytes, checksum_sha256)
  values
    (provider_id, 'national_id',
     'providers/' || provider_id || '/verification/00000000-0000-4000-8000-000000000001.png',
     'cni.png', 'image/png', 1024,
     repeat('a', 64));

  begin
    insert into public.provider_verification_documents
      (provider_id, document_type, file_path, file_name, mime_type,
       file_size_bytes, checksum_sha256)
    values
      (provider_id, 'national_id',
       'providers/' || provider_id || '/verification/00000000-0000-4000-8000-000000000002.png',
       'bad.png', 'image/png', 1024, 'not-a-sha256');
    raise exception 'malformed checksum was accepted';
  exception when check_violation then null;
  end;

  raise notice 'checksum constraint checks passed';
end
$$;
