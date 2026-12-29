-- Migration 0010: Disputes, audit log, favorites and recently viewed

create table public.disputes (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings (id),
  payment_id uuid references public.payments (id),
  opened_by uuid not null references public.users (id),
  opened_by_role text not null check (opened_by_role in ('customer', 'provider')),
  reason text not null,
  description text,
  status text not null default 'open'
    check (status in ('open', 'under_review', 'resolved', 'rejected', 'closed')),
  resolution text,
  resolution_type text
    check (resolution_type is null or resolution_type in
      ('full_refund', 'partial_refund', 'no_refund', 'other')),
  refund_amount_xof integer check (refund_amount_xof is null or refund_amount_xof >= 0),
  resolved_by uuid references public.users (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dispute_messages (
  id uuid primary key default uuid_generate_v4(),
  dispute_id uuid not null references public.disputes (id) on delete cascade,
  sender_id uuid not null references public.users (id),
  message text not null,
  created_at timestamptz not null default now()
);

-- Administrative audit trail (append-only)
create table public.admin_audit_logs (
  id uuid primary key default uuid_generate_v4(),
  actor_id uuid references public.users (id),
  actor_role text,
  action text not null,
  resource_type text not null,
  resource_id text,
  before_values jsonb,
  after_values jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);

create trigger trg_financial_disputes_updated_at
  before update on public.disputes
  for each row execute function public.set_updated_at();

create trigger trg_admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function public.protect_immutable();

-- Saved favorites (services and providers)
create table public.favorites (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  target_type text not null check (target_type in ('service', 'provider')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  unique (user_id, target_type, target_id)
);

-- Recently viewed services (bounded per user by backend pruning)
create table public.recently_viewed (
  user_id uuid not null references public.users (id) on delete cascade,
  service_id uuid not null references public.services (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (user_id, service_id)
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.disputes enable row level security;
alter table public.dispute_messages enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.favorites enable row level security;
alter table public.recently_viewed enable row level security;

create policy "disputes_select_parties" on public.disputes
  for select using (
    opened_by = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and public.user_id_for_provider(b.provider_id) = auth.uid()
    )
  );

create policy "dispute_messages_select_parties" on public.dispute_messages
  for select using (
    sender_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.disputes d
      where d.id = dispute_id and d.opened_by = auth.uid()
    )
    or exists (
      select 1 from public.disputes d
      join public.bookings b on b.id = d.booking_id
      where d.id = dispute_id
        and public.user_id_for_provider(b.provider_id) = auth.uid()
    )
  );

-- Audit logs: admin read only via API (service role). No direct policies.

create policy "favorites_cud_own" on public.favorites
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "recently_viewed_cud_own" on public.recently_viewed
  for all using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_disputes_booking on public.disputes (booking_id);
create index idx_disputes_status on public.disputes (status);
create index idx_dispute_messages_dispute on public.dispute_messages (dispute_id);
create index idx_admin_audit_logs_created on public.admin_audit_logs (created_at desc);
create index idx_admin_audit_logs_actor on public.admin_audit_logs (actor_id);
create index idx_favorites_user on public.favorites (user_id, target_type);
create index idx_recently_viewed_user on public.recently_viewed (user_id, viewed_at desc);