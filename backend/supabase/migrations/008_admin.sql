-- Migration 008: Admin, platform config, and audit log

-- Platform configuration
create table public.platform_config (
  id uuid default uuid_generate_v4() primary key,
  config_key text unique not null,
  config_value jsonb not null,
  description text,
  updated_by uuid references public.users(id),
  updated_at timestamp with time zone default now()
);

-- Audit log
create table public.audit_log (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id),
  action text not null,
  resource_type text not null,
  resource_id uuid,
  details jsonb default '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamp with time zone default now()
);

-- Disputes
create table public.disputes (
  id uuid default uuid_generate_v4() primary key,
  booking_id uuid references public.bookings(id) on delete cascade not null,
  payment_id uuid references public.payments(id) on delete cascade not null,
  customer_id uuid references public.users(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  reason text not null,
  status text not null check (status in ('open', 'under_review', 'resolved', 'closed')) default 'open',
  resolution text,
  resolved_by uuid references public.users(id),
  resolved_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.platform_config enable row level security;
alter table public.audit_log enable row level security;
alter table public.disputes enable row level security;

-- RLS Policies
create policy "Admins can manage platform config" on public.platform_config
  for all using (auth.uid() = (select id from users where role = 'admin' and id = auth.uid()));

create policy "Admins can view audit log" on public.audit_log
  for select using (auth.uid() = (select id from users where role = 'admin' and id = auth.uid()));

create policy "Users can view their own disputes" on public.disputes
  for select using (auth.uid() = customer_id or auth.uid() = provider_id);

-- Indexes
create index idx_platform_config_key on public.platform_config(config_key);
create index idx_audit_log_user on public.audit_log(user_id);
create index idx_audit_log_created_at on public.audit_log(created_at);
create index idx_disputes_booking on public.disputes(booking_id);
create index idx_disputes_status on public.disputes(status);

-- Insert default platform configuration
insert into public.platform_config (config_key, config_value, description) values
  ('global_commission_rate', '{"value": 10}'::jsonb, 'Global commission rate percentage'),
  ('min_payout_amount_xof', '{"value": 1000}'::jsonb, 'Minimum payout amount in XOF'),
  ('max_booking_advance_days', '{"value": 30}'::jsonb, 'Maximum days in advance for booking'),
  ('cancellation_window_hours', '{"value": 24}'::jsonb, 'Cancellation window in hours');
