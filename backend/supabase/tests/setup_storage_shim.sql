-- Minimal Supabase Storage schema shim for plain PostgreSQL test databases.
-- Run this BEFORE migrations when testing storage-related migrations.
-- It models only the columns used by migration 0014 and the RLS checks.

create schema if not exists storage;

create table if not exists storage.buckets (
  id text primary key,
  name text not null unique,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets (id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now()
);

alter table storage.objects enable row level security;
