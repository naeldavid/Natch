-- Migration 0002: Users, user profiles and booking addresses
--
-- IMPORTANT: passwords are managed exclusively by Supabase Auth (auth.users).
-- The public schema never stores password hashes.

create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text unique not null,
  role text not null default 'customer' check (role in ('customer', 'provider', 'admin')),
  phone text,
  phone_verified boolean not null default false,
  email_verified boolean not null default false,
  apple_user_id text unique,
  locale text not null default 'fr',
  is_active boolean not null default true,
  suspended_at timestamptz,
  suspended_reason text,
  deleted_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_profiles (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  first_name text,
  last_name text,
  avatar_url text,
  date_of_birth date,
  gender text check (gender in ('male', 'female', 'other')),
  notification_preferences jsonb not null default '{}'::jsonb,
  privacy_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.booking_addresses (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  label text,
  recipient_name text,
  phone text,
  address_line_1 text not null,
  address_line_2 text,
  city text not null,
  region text,
  postal_code text,
  country text not null default 'SN',
  latitude double precision,
  longitude double precision,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Only one default address per user
create unique index idx_booking_addresses_default
  on public.booking_addresses (user_id)
  where is_default;

-- ---------------------------------------------------------------------------
-- Role helper (security definer so RLS policies can use it without recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and u.role = 'admin'
      and u.is_active
      and u.deleted_at is null
  );
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger trg_users_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

create trigger trg_user_profiles_updated_at
  before update on public.user_profiles
  for each row execute function public.set_updated_at();

create trigger trg_booking_addresses_updated_at
  before update on public.booking_addresses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Writes to transactional data go through the backend (service role).
-- Users may directly manage their own non-financial profile data.
-- ---------------------------------------------------------------------------
alter table public.users enable row level security;
alter table public.user_profiles enable row level security;
alter table public.booking_addresses enable row level security;

create policy "users_select_own" on public.users
  for select using (id = auth.uid());

create policy "user_profiles_select_own" on public.user_profiles
  for select using (user_id = auth.uid());

create policy "user_profiles_update_own" on public.user_profiles
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "booking_addresses_cud_own" on public.booking_addresses
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_users_role on public.users (role);
create index idx_users_phone on public.users (phone);
create index idx_booking_addresses_user on public.booking_addresses (user_id);