-- Local-testing shim that mimics the Supabase environment:
--   * auth schema + auth.users table
--   * auth.uid() reading request.jwt.claims (set by PostgREST in production)
-- Run this BEFORE the migrations on a plain PostgreSQL database.

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub',
    ''
  )::uuid;
$$;

grant usage on schema auth to public;