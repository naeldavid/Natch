-- Migration 002: Provider profiles, verification, and payment accounts

-- Provider profiles
create table public.provider_profiles (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null unique,
  business_name text not null,
  description text,
  coverage_radius_km double precision default 10,
  base_latitude double precision,
  base_longitude double precision,
  is_available boolean default true,
  verification_status text not null check (verification_status in ('unverified', 'pending_verification', 'verified', 'suspended')) default 'unverified',
  verification_submitted_at timestamp with time zone,
  verification_approved_at timestamp with time zone,
  rejection_reason text,
  average_rating double precision default 0,
  total_reviews integer default 0,
  total_completed_bookings integer default 0,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Provider verification documents
create table public.provider_verification_documents (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  document_type text not null,
  file_url text not null,
  file_name text not null,
  mime_type text not null,
  file_size_bytes integer not null,
  status text not null check (status in ('pending', 'approved', 'rejected')) default 'pending',
  reviewed_at timestamp with time zone,
  reviewed_by uuid references public.users(id),
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Provider payment accounts (PayDunya)
create table public.provider_payment_accounts (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null unique,
  paydunya_account_id text,
  account_type text not null default 'paydunya',
  onboarding_complete boolean default false,
  onboarding_url text,
  onboarding_expires_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Provider weekly availability
create table public.provider_availability (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  day_of_week integer not null check (day_of_week >= 0 and day_of_week <= 6),
  start_time time not null,
  end_time time not null,
  is_active boolean default true,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  unique(provider_id, day_of_week, start_time, end_time)
);

-- Provider unavailable dates
create table public.provider_unavailable_dates (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  start_date date not null,
  end_date date not null,
  reason text,
  created_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.provider_profiles enable row level security;
alter table public.provider_verification_documents enable row level security;
alter table public.provider_payment_accounts enable row level security;
alter table public.provider_availability enable row level security;
alter table public.provider_unavailable_dates enable row level security;

-- RLS Policies
create policy "Providers can view their own profile" on public.provider_profiles
  for select using (auth.uid() = user_id);

create policy "Providers can update their own profile" on public.provider_profiles
  for update using (auth.uid() = user_id);

create policy "Providers can view verification documents" on public.provider_verification_documents
  for select using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can submit verification documents" on public.provider_verification_documents
  for insert with check (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can view payment accounts" on public.provider_payment_accounts
  for select using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can view availability" on public.provider_availability
  for select using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can manage availability" on public.provider_availability
  for all using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

-- Indexes
create index idx_provider_profiles_user_id on public.provider_profiles(user_id);
create index idx_provider_profiles_verification on public.provider_profiles(verification_status);
create index idx_provider_verification_docs_provider on public.provider_verification_documents(provider_id);
create index idx_provider_payment_accounts_provider on public.provider_payment_accounts(provider_id);
create index idx_provider_availability_provider on public.provider_availability(provider_id);
create index idx_provider_unavailable_dates_provider on public.provider_unavailable_dates(provider_id);
