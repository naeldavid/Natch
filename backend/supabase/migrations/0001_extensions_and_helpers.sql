-- Migration 0001: Extensions and shared helper functions
-- Natch marketplace — Senegal (XOF, fr, Africa/Dakar)

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- updated_at trigger helper
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.current_user_id()
returns uuid
language sql
stable
as $$
  select auth.uid();
$$;

-- Role-dependent helpers (is_admin, provider lookups) are defined in later
-- migrations, after the tables they reference exist.

-- ---------------------------------------------------------------------------
-- Immutable-table guard: blocks UPDATE/DELETE on financial tables.
-- Financial records are append-only; corrections happen via reversal entries.
-- ---------------------------------------------------------------------------
create or replace function public.protect_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'table %.% is immutable', tg_table_name, tg_table_schema;
end;
$$;

-- ---------------------------------------------------------------------------
-- Realtime publication (only exists on Supabase; guarded for local testing)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.messages;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.bookings;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.conversations;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;