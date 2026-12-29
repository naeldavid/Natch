-- Migration 0003: Provider profiles, verification, payment accounts

create table public.provider_profiles (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null unique references public.users (id) on delete cascade,
  business_name text not null,
  description text,
  phone text,
  city text,
  address text,
  avatar_url text,
  years_experience integer check (years_experience is null or years_experience >= 0),
  coverage_areas text[],
  is_available boolean not null default true,
  -- Business rules for bookings
  slot_duration_minutes integer not null default 60 check (slot_duration_minutes between 15 and 480),
  max_concurrent_bookings integer not null default 1 check (max_concurrent_bookings between 1 and 20),
  -- Verification lifecycle: unverified -> pending_verification -> verified | suspended
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'pending_verification', 'verified', 'suspended')),
  verification_submitted_at timestamptz,
  verification_reviewed_at timestamptz,
  rejection_reason text,
  -- Aggregates maintained by triggers
  average_rating double precision not null default 0,
  total_reviews integer not null default 0,
  total_completed_bookings integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Public marketplace visibility of providers (limited, non-sensitive fields)
comment on table public.provider_profiles is
  'Public fields (business_name, description, rating) are readable via the services API; RLS restricts direct table access.';

create table public.provider_verification_documents (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  document_type text not null check (document_type in ('national_id', 'passport', 'business_permit', 'certificate', 'other')),
  file_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size_bytes integer not null check (file_size_bytes > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  reviewed_by uuid references public.users (id),
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Full history of verification decisions (admin actions)
create table public.provider_verification_history (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  from_status text,
  to_status text not null,
  reason text,
  reviewed_by uuid references public.users (id),
  created_at timestamptz not null default now()
);

-- Provider payout/bank/mobile-money account at the payment provider.
-- NOTE: no funds are ever held by Natch; the payment provider settles directly.
create table public.provider_payment_accounts (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null unique references public.provider_profiles (id) on delete cascade,
  payment_provider text not null default 'paydunya',
  external_account_id text,
  account_status text not null default 'not_started'
    check (account_status in ('not_started', 'pending', 'ready', 'rejected', 'suspended')),
  payout_method text check (payout_method in ('orange_money', 'wave', 'moov_money', 'bank')),
  payout_destination_masked text,
  onboarding_url text,
  onboarding_expires_at timestamptz,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ownership helpers (defined after provider_profiles exists)
-- ---------------------------------------------------------------------------
create or replace function public.provider_id_for_user(p_user_id uuid)
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from public.provider_profiles where user_id = p_user_id;
$$;

create or replace function public.user_id_for_provider(p_provider_id uuid)
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select user_id from public.provider_profiles where id = p_provider_id;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger trg_provider_profiles_updated_at
  before update on public.provider_profiles
  for each row execute function public.set_updated_at();

create trigger trg_provider_verification_documents_updated_at
  before update on public.provider_verification_documents
  for each row execute function public.set_updated_at();

create trigger trg_provider_payment_accounts_updated_at
  before update on public.provider_payment_accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Provider profiles are public-readable in limited form through the API.
-- Direct table reads: owner + admin only. All writes go through the backend.
-- ---------------------------------------------------------------------------
alter table public.provider_profiles enable row level security;
alter table public.provider_verification_documents enable row level security;
alter table public.provider_verification_history enable row level security;
alter table public.provider_payment_accounts enable row level security;

create policy "provider_profiles_select_own" on public.provider_profiles
  for select using (user_id = auth.uid() or public.is_admin());

create policy "provider_verification_documents_select_own" on public.provider_verification_documents
  for select using (public.user_id_for_provider(provider_id) = auth.uid() or public.is_admin());

create policy "provider_verification_history_select_own" on public.provider_verification_history
  for select using (public.user_id_for_provider(provider_id) = auth.uid() or public.is_admin());

create policy "provider_payment_accounts_select_own" on public.provider_payment_accounts
  for select using (public.user_id_for_provider(provider_id) = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_provider_profiles_user on public.provider_profiles (user_id);
create index idx_provider_profiles_verification on public.provider_profiles (verification_status);
create index idx_provider_verification_docs_provider on public.provider_verification_documents (provider_id);
create index idx_provider_verification_history_provider on public.provider_verification_history (provider_id);
create index idx_provider_payment_accounts_provider on public.provider_payment_accounts (provider_id);