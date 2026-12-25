-- Migration 005: Payments, commissions, payouts, and refunds

-- Payments
create table public.payments (
  id uuid default uuid_generate_v4() primary key,
  booking_id uuid references public.bookings(id) on delete cascade not null,
  customer_id uuid references public.users(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  payment_provider text not null default 'paydunya',
  payment_method text not null check (payment_method in ('orange_money', 'wave', 'card', 'bank_transfer', 'paydunya')),
  status text not null check (status in ('pending', 'processing', 'succeeded', 'failed', 'cancelled', 'refunded')) default 'pending',
  amount_xof integer not null,
  currency text not null default 'XOF',
  commission_amount_xof integer not null default 0,
  platform_amount_xof integer not null default 0,
  provider_amount_xof integer not null default 0,
  provider_transaction_id text,
  payment_url text,
  expires_at timestamp with time zone,
  idempotency_key text unique,
  metadata jsonb default '{}'::jsonb,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Commission records
create table public.commissions (
  id uuid default uuid_generate_v4() primary key,
  payment_id uuid references public.payments(id) on delete cascade not null,
  booking_id uuid references public.bookings(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  commission_rate double precision not null,
  commission_amount_xof integer not null,
  platform_amount_xof integer not null,
  provider_amount_xof integer not null,
  status text not null check (status in ('pending', 'paid', 'disputed')) default 'pending',
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Payouts
create table public.payouts (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  amount_xof integer not null,
  currency text not null default 'XOF',
  status text not null check (status in ('pending', 'processing', 'paid', 'failed')) default 'pending',
  provider_reference text,
  failure_reason text,
  completed_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Payout items (links payouts to payments/commissions)
create table public.payout_items (
  id uuid default uuid_generate_v4() primary key,
  payout_id uuid references public.payouts(id) on delete cascade not null,
  payment_id uuid references public.payments(id) on delete cascade not null,
  commission_id uuid references public.commissions(id) on delete cascade not null,
  amount_xof integer not null,
  created_at timestamp with time zone default now()
);

-- Refunds
create table public.refunds (
  id uuid default uuid_generate_v4() primary key,
  payment_id uuid references public.payments(id) on delete cascade not null,
  booking_id uuid references public.bookings(id) on delete cascade not null,
  amount_xof integer not null,
  reason text not null check (reason in ('customer_request', 'provider_cancelled', 'admin_action', 'dispute_resolution')),
  status text not null check (status in ('pending', 'processing', 'succeeded', 'failed')) default 'pending',
  provider_transaction_id text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.payments enable row level security;
alter table public.commissions enable row level security;
alter table public.payouts enable row level security;
alter table public.payout_items enable row level security;
alter table public.refunds enable row level security;

-- RLS Policies
create policy "Users can view their own payments" on public.payments
  for select using (auth.uid() = customer_id or auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can view their commissions" on public.commissions
  for select using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Providers can view their payouts" on public.payouts
  for select using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Users can view their own refunds" on public.refunds
  for select using (auth.uid() = (select customer_id from payments where id = payment_id) or auth.uid() = (select provider_id from payments where id = payment_id));

-- Indexes
create index idx_payments_booking on public.payments(booking_id);
create index idx_payments_customer on public.payments(customer_id);
create index idx_payments_provider on public.payments(provider_id);
create index idx_payments_status on public.payments(status);
create index idx_payments_idempotency on public.payments(idempotency_key);
create index idx_commissions_payment on public.commissions(payment_id);
create index idx_commissions_provider on public.commissions(provider_id);
create index idx_payouts_provider on public.payouts(provider_id);
create index idx_payouts_status on public.payouts(status);
create index idx_refunds_payment on public.refunds(payment_id);
create index idx_refunds_status on public.refunds(status);
