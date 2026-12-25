-- Migration 004: Bookings and booking addresses

-- Bookings
create table public.bookings (
  id uuid default uuid_generate_v4() primary key,
  booking_number text unique not null,
  service_id uuid references public.services(id) on delete cascade not null,
  customer_id uuid references public.users(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  status text not null check (status in ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled', 'disputed')) default 'pending',
  scheduled_start_at timestamp with time zone not null,
  scheduled_end_at timestamp with time zone not null,
  actual_start_at timestamp with time zone,
  actual_end_at timestamp with time zone,
  service_address_id uuid references public.booking_addresses(id),
  customer_notes text,
  provider_notes text,
  cancellation_reason text,
  cancelled_by uuid references public.users(id),
  cancelled_at timestamp with time zone,
  confirmed_at timestamp with time zone,
  completed_at timestamp with time zone,
  total_amount_xof integer not null,
  commission_amount_xof integer not null default 0,
  platform_amount_xof integer not null default 0,
  provider_amount_xof integer not null default 0,
  idempotency_key text unique,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Booking selected options
create table public.booking_selected_options (
  id uuid default uuid_generate_v4() primary key,
  booking_id uuid references public.bookings(id) on delete cascade not null,
  option_id uuid references public.service_options(id) on delete cascade not null,
  additional_price_xof integer not null default 0,
  created_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.bookings enable row level security;
alter table public.booking_selected_options enable row level security;

-- RLS Policies
create policy "Users can view their own bookings" on public.bookings
  for select using (auth.uid() = customer_id or auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Customers can create bookings" on public.bookings
  for insert with check (auth.uid() = customer_id);

create policy "Providers and customers can update their bookings" on public.bookings
  for update using (auth.uid() = customer_id or auth.uid() = (select user_id from provider_profiles where id = provider_id));

-- Indexes
create index idx_bookings_customer on public.bookings(customer_id);
create index idx_bookings_provider on public.bookings(provider_id);
create index idx_bookings_status on public.bookings(status);
create index idx_bookings_scheduled_start on public.bookings(scheduled_start_at);
create index idx_bookings_idempotency on public.bookings(idempotency_key);
create index idx_booking_selected_options_booking on public.booking_selected_options(booking_id);
