-- Migration 0005: Provider availability — weekly schedules and unavailable dates.
-- Slot generation lives in 0006 (it depends on the bookings table).

-- Weekly recurring working windows (day_of_week: 0 = Monday … 6 = Sunday)
create table public.provider_availability (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  day_of_week integer not null check (day_of_week between 0 and 6),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, day_of_week, start_time, end_time),
  check (end_time > start_time)
);

-- Date-range unavailability (vacation, illness, …)
create table public.provider_unavailable_dates (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  start_date date not null,
  end_date date not null,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create trigger trg_provider_availability_updated_at
  before update on public.provider_availability
  for each row execute function public.set_updated_at();

create trigger trg_provider_unavailable_dates_updated_at
  before update on public.provider_unavailable_dates
  for each row execute function public.set_updated_at();

alter table public.provider_availability enable row level security;
alter table public.provider_unavailable_dates enable row level security;

create policy "provider_availability_select_own" on public.provider_availability
  for select using (public.user_id_for_provider(provider_id) = auth.uid() or public.is_admin());

create policy "provider_unavailable_dates_select_own" on public.provider_unavailable_dates
  for select using (public.user_id_for_provider(provider_id) = auth.uid() or public.is_admin());

create index idx_provider_availability_provider on public.provider_availability (provider_id, day_of_week);
create index idx_provider_unavailable_dates_provider on public.provider_unavailable_dates (provider_id, start_date, end_date);