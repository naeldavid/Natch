-- Migration 0007: Financial core — platform config, payments, ledger,
-- payouts, payout items and refunds.
--
-- Money rules:
--   * All amounts are integer XOF (no sub-unit; never floating point).
--   * The global commission is expressed in basis points (1 bp = 0.01 %).
--     It is UNSET by default: no commission row exists until an administrator
--     configures it. Payments cannot be created while it is unset.
--   * Every payment stores the commission basis points used (snapshot).
--     Changing the global rate never affects historical records.
--   * The financial ledger is append-only. Corrections are reversal entries.
--   * Natch never holds funds. "Provider payable" ledger entries represent
--     amounts owed to providers, settled directly by the payment provider.

-- ---------------------------------------------------------------------------
-- Platform configuration (key/value JSON). Business-critical keys:
--   global_commission_bps : integer, 0..10000 — ABSENT until admin sets it
--   payments_enabled      : boolean — must be explicitly enabled
--   min_payout_amount_xof : integer
--   max_booking_advance_days / cancellation_window_hours : operational limits
-- ---------------------------------------------------------------------------
create table public.platform_config (
  id uuid primary key default uuid_generate_v4(),
  config_key text not null unique,
  config_value jsonb not null,
  description text,
  is_secret boolean not null default false,
  updated_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_platform_config_updated_at
  before update on public.platform_config
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Payments: one row per payment attempt against a booking.
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings (id),
  customer_id uuid not null references public.users (id),
  provider_id uuid not null references public.provider_profiles (id),

  payment_provider text not null default 'paydunya',
  payment_method text
    check (payment_method is null or payment_method in
      ('orange_money', 'wave', 'moov_money', 'card', 'bank_transfer')),

  -- created -> pending (sent to provider checkout) -> succeeded | failed | cancelled
  status text not null default 'created'
    check (status in ('created', 'pending', 'succeeded', 'failed', 'cancelled',
                      'refunded', 'partially_refunded')),

  amount_xof integer not null check (amount_xof > 0),
  currency text not null default 'XOF',

  -- Commission snapshot (immutable for the life of this payment)
  commission_bps_snapshot integer
    check (commission_bps_snapshot is null
           or (commission_bps_snapshot between 0 and 10000)),
  commission_amount_xof integer not null default 0
    check (commission_amount_xof >= 0),
  provider_amount_xof integer not null default 0
    check (provider_amount_xof >= 0),

  refunded_amount_xof integer not null default 0
    check (refunded_amount_xof >= 0),

  provider_reference text,          -- PayDunya invoice token
  provider_transaction_id text,     -- PayDunya transaction id
  payment_url text,                 -- hosted checkout URL handed to the client
  expires_at timestamptz,
  failure_reason text,

  idempotency_key text unique,
  metadata jsonb not null default '{}'::jsonb,

  paid_at timestamptz,
  failed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- The split must always add up (integer arithmetic)
  check (amount_xof = commission_amount_xof + provider_amount_xof
         or status in ('created', 'failed', 'cancelled'))
);

-- ---------------------------------------------------------------------------
-- Payouts: money moved from the payment provider to a provider's account.
-- A payout is only 'paid' when the payment provider confirms settlement.
-- ---------------------------------------------------------------------------
create table public.payouts (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id),
  amount_xof integer not null check (amount_xof > 0),
  currency text not null default 'XOF',
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  payment_provider text not null default 'paydunya',
  provider_reference text,
  failure_reason text,
  requested_by uuid references public.users (id),
  requested_at timestamptz not null default now(),
  initiated_at timestamptz,
  settled_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payout_items (
  id uuid primary key default uuid_generate_v4(),
  payout_id uuid not null references public.payouts (id) on delete cascade,
  payment_id uuid not null references public.payments (id),
  provider_amount_xof integer not null check (provider_amount_xof > 0),
  created_at timestamptz not null default now(),
  unique (payout_id, payment_id)
);

-- ---------------------------------------------------------------------------
-- Refunds
-- ---------------------------------------------------------------------------
create table public.refunds (
  id uuid primary key default uuid_generate_v4(),
  payment_id uuid not null references public.payments (id),
  booking_id uuid not null references public.bookings (id),
  amount_xof integer not null check (amount_xof > 0),
  currency text not null default 'XOF',
  reason text not null check (reason in (
    'customer_request', 'provider_cancelled', 'admin_action',
    'dispute_resolution', 'payment_failure'
  )),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'succeeded', 'failed')),
  requested_by uuid references public.users (id),
  provider_reference text,
  provider_transaction_id text,
  failure_reason text,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Financial ledger: append-only double-entry-style record.
-- Every financial movement (capture, commission allocation, provider payable,
-- payout, refund, reversal) writes one or more rows here so the full financial
-- state of any transaction can be reconstructed.
--
-- account kinds:
--   platform            — Natch commission revenue
--   provider            — provider payable/receivable (provider_id set)
--   customer            — customer paid/refunded (customer_id set)
-- ---------------------------------------------------------------------------
create table public.financial_ledger (
  id uuid primary key default uuid_generate_v4(),
  entry_type text not null check (entry_type in (
    'payment_captured',        -- customer money received (gross)
    'commission_allocated',    -- platform commission portion
    'provider_payable',        -- amount owed to the provider
    'payout_initiated',        -- payout requested to the payment provider
    'payout_settled',          -- payout confirmed by the payment provider
    'payout_failed_reversal',  -- failed payout returned to provider balance
    'refund_issued',           -- money returned to customer
    'commission_reversal',     -- commission returned on refund
    'provider_receivable_reversal',
    'adjustment'               -- manual admin correction (with reason)
  )),
  account text not null check (account in ('platform', 'provider', 'customer')),
  amount_xof integer not null,     -- signed: positive = credit to account
  currency text not null default 'XOF',
  booking_id uuid references public.bookings (id),
  payment_id uuid references public.payments (id),
  payout_id uuid references public.payouts (id),
  refund_id uuid references public.refunds (id),
  provider_id uuid references public.provider_profiles (id),
  customer_id uuid references public.users (id),
  idempotency_key text unique,
  reason text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
  -- no updated_at: rows are never modified
);

create trigger trg_financial_ledger_immutable
  before update or delete on public.financial_ledger
  for each row execute function public.protect_immutable();

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

create trigger trg_payouts_updated_at
  before update on public.payouts
  for each row execute function public.set_updated_at();

create trigger trg_refunds_updated_at
  before update on public.refunds
  for each row execute function public.set_updated_at();

-- Platform config is admin-only and effectively immutable through the API;
-- updates are allowed (rate changes) but every change is audit-logged by the
-- backend. Direct authenticated writes are forbidden by RLS (no policies).

-- ---------------------------------------------------------------------------
-- Row Level Security — reads only; all writes go through the backend.
-- ---------------------------------------------------------------------------
alter table public.platform_config enable row level security;
alter table public.payments enable row level security;
alter table public.financial_ledger enable row level security;
alter table public.payouts enable row level security;
alter table public.payout_items enable row level security;
alter table public.refunds enable row level security;

-- Non-secret platform config is readable by everyone (apps need to know,
-- e.g. whether payments are enabled). Secret values are never exposed.
create policy "platform_config_select_public_non_secret" on public.platform_config
  for select using (not is_secret);

create policy "payments_select_participants" on public.payments
  for select using (
    customer_id = auth.uid()
    or public.user_id_for_provider(provider_id) = auth.uid()
    or public.is_admin()
  );

create policy "ledger_select_participants" on public.financial_ledger
  for select using (
    public.is_admin()
    or (account = 'provider'
        and public.user_id_for_provider(provider_id) = auth.uid())
    or (account = 'customer' and customer_id = auth.uid())
  );

create policy "payouts_select_provider" on public.payouts
  for select using (
    public.user_id_for_provider(provider_id) = auth.uid()
    or public.is_admin()
  );

create policy "payout_items_select_provider" on public.payout_items
  for select using (
    exists (
      select 1 from public.payouts po
      where po.id = payout_id
        and (public.user_id_for_provider(po.provider_id) = auth.uid()
             or public.is_admin())
    )
  );

create policy "refunds_select_participants" on public.refunds
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.payments pa
      where pa.id = payment_id
        and (pa.customer_id = auth.uid()
             or public.user_id_for_provider(pa.provider_id) = auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_payments_booking on public.payments (booking_id);
create index idx_payments_customer on public.payments (customer_id);
create index idx_payments_provider on public.payments (provider_id);
create index idx_payments_status on public.payments (status);
create index idx_payments_provider_reference on public.payments (provider_reference);
create index idx_ledger_payment on public.financial_ledger (payment_id);
create index idx_ledger_provider on public.financial_ledger (provider_id);
create index idx_ledger_created on public.financial_ledger (created_at);
create index idx_payouts_provider on public.payouts (provider_id);
create index idx_payouts_status on public.payouts (status);
create index idx_payout_items_payout on public.payout_items (payout_id);
create index idx_refunds_payment on public.refunds (payment_id);
create index idx_refunds_status on public.refunds (status);

-- ---------------------------------------------------------------------------
-- get_provider_balance(provider_id)
-- Provider balance:
--   earnings  = sum of provider_payable ledger entries
--   paid_out  = sum of payout_settled ledger entries (confirmed by provider)
--   in_flight = payouts in pending/processing status (not yet confirmed)
--   available = earnings - paid_out - in_flight  (floor 0)
-- A payout only reduces "available" permanently once confirmed paid.
-- ---------------------------------------------------------------------------
create or replace function public.get_provider_balance(p_provider_id uuid)
returns table (
  total_earnings_xof integer,
  paid_out_xof integer,
  pending_payout_xof integer,
  available_xof integer
)
language sql
stable
as $$
with ledger as (
  select
    coalesce(sum(amount_xof) filter (where entry_type = 'provider_payable'), 0)::integer
      as earnings,
    coalesce(sum(-amount_xof) filter (where entry_type = 'payout_settled'), 0)::integer
      as paid_out
  from public.financial_ledger
  where provider_id = p_provider_id
),
in_flight as (
  select coalesce(sum(amount_xof) filter (where status in ('pending', 'processing')), 0)::integer
    as pending_amount
  from public.payouts
  where provider_id = p_provider_id
)
select
  l.earnings,
  l.paid_out,
  f.pending_amount,
  greatest(0, l.earnings - l.paid_out - f.pending_amount)
from ledger l, in_flight f;
$$;