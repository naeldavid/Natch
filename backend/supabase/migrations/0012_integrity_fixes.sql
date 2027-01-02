-- Migration 0012: Integrity fixes for booking options, financial races,
-- review rating aggregation and atomic payout allocation.

-- ---------------------------------------------------------------------------
-- Booking RPC: strict package/add-on ownership validation + full-day working
-- window check. Replaces the function from migration 0006.
-- ---------------------------------------------------------------------------
create or replace function public.create_booking_with_capacity_check(
  p_service_id uuid,
  p_customer_id uuid,
  p_scheduled_start timestamptz,
  p_package_ids uuid[] default '{}',
  p_add_on_ids uuid[] default '{}',
  p_address_snapshot jsonb default null,
  p_customer_notes text default null,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_service public.services;
  v_provider public.provider_profiles;
  v_booking_id uuid;
  v_base_price integer;
  v_packages_price integer := 0;
  v_addons_price integer := 0;
  v_travel_fee integer := 0;
  v_total integer;
  v_duration_min integer;
  v_slot_end timestamptz;
  v_conflict_count integer;
  v_package_ids uuid[] := coalesce(p_package_ids, '{}');
  v_add_on_ids uuid[] := coalesce(p_add_on_ids, '{}');
  v_expected integer;
  v_actual integer;
begin
  -- Idempotent replay (scoped to the same customer)
  if p_idempotency_key is not null then
    select b.id into v_booking_id
    from public.bookings b
    where b.idempotency_key = p_idempotency_key
      and b.customer_id = p_customer_id;
    if v_booking_id is not null then
      return v_booking_id;
    end if;
    -- Never silently reuse another customer's idempotency key.
    if exists (select 1 from public.bookings b where b.idempotency_key = p_idempotency_key) then
      raise exception 'IDEMPOTENCY_KEY_CONFLICT' using errcode = 'NCH07';
    end if;
  end if;

  if p_scheduled_start <= now() then
    raise exception 'BOOKING_IN_PAST' using errcode = 'NCH08';
  end if;

  select * into v_service
  from public.services
  where id = p_service_id
    and deleted_at is null
    and is_active
    and moderation_status = 'approved'
  for share;

  if not found then
    raise exception 'SERVICE_NOT_AVAILABLE' using errcode = 'NCH01';
  end if;

  select * into v_provider
  from public.provider_profiles
  where id = v_service.provider_id
    and is_available
    and verification_status = 'verified'
  for share;

  if not found then
    raise exception 'PROVIDER_NOT_AVAILABLE' using errcode = 'NCH02';
  end if;

  -- Serialize concurrent booking attempts for this provider
  perform pg_advisory_xact_lock(hashtext(v_provider.id::text));

  -- Validate every package: active, owned by this service, no duplicates.
  v_expected := coalesce(array_length(v_package_ids, 1), 0);
  if v_expected > 0 then
    if v_expected <> (select count(distinct id) from unnest(v_package_ids) as id) then
      raise exception 'PACKAGE_NOT_AVAILABLE' using errcode = 'NCH03';
    end if;
    select count(*) into v_actual
    from public.service_packages sp
    where sp.id = any (v_package_ids)
      and sp.service_id = p_service_id
      and sp.is_active;
    if v_actual <> v_expected then
      raise exception 'PACKAGE_NOT_AVAILABLE' using errcode = 'NCH03';
    end if;

    select coalesce(sum(sp.duration_minutes), 0)
      into v_duration_min
    from public.service_packages sp
    where sp.id = any (v_package_ids)
      and sp.service_id = p_service_id
      and sp.is_active;
  end if;

  -- Validate every add-on: active, owned by this service, no duplicates.
  v_expected := coalesce(array_length(v_add_on_ids, 1), 0);
  if v_expected > 0 then
    if v_expected <> (select count(distinct id) from unnest(v_add_on_ids) as id) then
      raise exception 'ADDON_NOT_AVAILABLE' using errcode = 'NCH09';
    end if;
    select count(*) into v_actual
    from public.service_add_ons sa
    where sa.id = any (v_add_on_ids)
      and sa.service_id = p_service_id
      and sa.is_active;
    if v_actual <> v_expected then
      raise exception 'ADDON_NOT_AVAILABLE' using errcode = 'NCH09';
    end if;
  end if;

  if v_duration_min is null or v_duration_min = 0 then
    v_duration_min := v_service.estimated_duration_minutes;
  end if;
  if v_duration_min is null or v_duration_min <= 0 then
    v_duration_min := v_provider.slot_duration_minutes;
  end if;

  v_slot_end := p_scheduled_start + make_interval(mins => v_duration_min);

  -- Capacity / overlap check
  select count(*) into v_conflict_count
  from public.bookings b
  where b.provider_id = v_provider.id
    and b.status in ('pending', 'accepted', 'confirmed', 'in_progress')
    and tstzrange(b.scheduled_start_at, b.scheduled_end_at) &&
        tstzrange(p_scheduled_start, v_slot_end);

  if v_conflict_count >= v_provider.max_concurrent_bookings then
    raise exception 'SLOT_UNAVAILABLE' using errcode = 'NCH04';
  end if;

  -- Unavailable dates check
  if exists (
    select 1
    from public.provider_unavailable_dates ud
    where ud.provider_id = v_provider.id
      and (p_scheduled_start at time zone 'Africa/Dakar')::date
          between ud.start_date and ud.end_date
  ) then
    raise exception 'PROVIDER_UNAVAILABLE_ON_DATE' using errcode = 'NCH05';
  end if;

  -- Working-hours validation: the whole booking must fit inside one of the
  -- provider's active weekly windows for that local weekday and not cross
  -- midnight into another day.
  if not exists (
    select 1
    from public.provider_availability wa
    where wa.provider_id = v_provider.id
      and wa.is_active
      and wa.day_of_week =
          extract(isodow from (p_scheduled_start at time zone 'Africa/Dakar'))::integer - 1
      and (p_scheduled_start at time zone 'Africa/Dakar')::time >= wa.start_time
      and (v_slot_end at time zone 'Africa/Dakar')::time <= wa.end_time
      and (v_slot_end at time zone 'Africa/Dakar')::date =
          (p_scheduled_start at time zone 'Africa/Dakar')::date
  ) then
    raise exception 'OUTSIDE_WORKING_HOURS' using errcode = 'NCH06';
  end if;

  -- Price server-side from catalog
  select base_price_xof into v_base_price
  from public.services
  where id = p_service_id;

  select coalesce(sum(sp.price_xof), 0) into v_packages_price
  from public.service_packages sp
  where sp.id = any (v_package_ids)
    and sp.service_id = p_service_id
    and sp.is_active;

  select coalesce(sum(sa.price_xof), 0) into v_addons_price
  from public.service_add_ons sa
  where sa.id = any (v_add_on_ids)
    and sa.service_id = p_service_id
    and sa.is_active;

  select coalesce(sum(sl.travel_fee_xof), 0) into v_travel_fee
  from public.service_locations sl
  where sl.service_id = p_service_id
    and sl.is_primary;

  v_total := v_base_price + v_packages_price + v_addons_price + v_travel_fee;

  insert into public.bookings (
    service_id, customer_id, provider_id,
    scheduled_start_at, scheduled_end_at,
    address_snapshot, customer_notes,
    base_price_xof, packages_price_xof, add_ons_price_xof, travel_fee_xof,
    total_amount_xof, idempotency_key, status
  ) values (
    p_service_id, p_customer_id, v_provider.id,
    p_scheduled_start, v_slot_end,
    p_address_snapshot, p_customer_notes,
    v_base_price, v_packages_price, v_addons_price, v_travel_fee,
    v_total, p_idempotency_key, 'pending'
  )
  returning id into v_booking_id;

  insert into public.booking_selected_options (booking_id, option_type, option_id, name_fr_snapshot, price_xof_snapshot)
  select v_booking_id, 'package', sp.id, sp.name_fr, sp.price_xof
  from public.service_packages sp
  where sp.id = any (v_package_ids)
    and sp.service_id = p_service_id
    and sp.is_active;

  insert into public.booking_selected_options (booking_id, option_type, option_id, name_fr_snapshot, price_xof_snapshot)
  select v_booking_id, 'add_on', sa.id, sa.name_fr, sa.price_xof
  from public.service_add_ons sa
  where sa.id = any (v_add_on_ids)
    and sa.service_id = p_service_id
    and sa.is_active;

  insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, changed_by_role)
  values (v_booking_id, null, 'pending', p_customer_id, 'customer');

  return v_booking_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Financial invariants / race prevention
-- ---------------------------------------------------------------------------

-- At most one active (non-terminal) payment attempt per booking.
-- Expired attempts must be marked failed before creating a new one.
create unique index if not exists idx_payments_one_active_per_booking
  on public.payments (booking_id)
  where status in ('created', 'pending');

-- At most one pending/processing refund reservation per payment.
create unique index if not exists idx_refunds_one_active_per_payment
  on public.refunds (payment_id)
  where status in ('pending', 'processing');

-- Payout idempotency per provider (key stored in metadata).
create unique index if not exists idx_payouts_provider_idempotency
  on public.payouts (provider_id, (metadata ->> 'idempotency_key'))
  where metadata ? 'idempotency_key';

-- At most one open dispute per booking.
create unique index if not exists idx_disputes_one_active_per_booking
  on public.disputes (booking_id)
  where status in ('open', 'under_review');

-- ---------------------------------------------------------------------------
-- Atomic payout request: advisory lock per provider, idempotency check,
-- balance check, FIFO allocation across succeeded/partially_refunded payments
-- (including refund reversals) and payout_items insert in one transaction.
-- ---------------------------------------------------------------------------
create or replace function public.create_payout_request(
  p_provider_id uuid,
  p_amount_xof integer,
  p_idempotency_key text,
  p_payment_provider text default 'paydunya',
  p_requested_by uuid default null
)
returns table (
  payout_id uuid,
  status text,
  amount_xof integer,
  created boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payout public.payouts;
  v_balance record;
  v_remaining integer := p_amount_xof;
  v_candidate record;
  v_take integer;
begin
  if p_amount_xof is null or p_amount_xof <= 0 then
    raise exception 'INVALID_PAYOUT_AMOUNT' using errcode = 'NCH12';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_provider_id::text));

  -- Idempotent replay scoped to provider.
  if p_idempotency_key is not null then
    select po.* into v_payout
    from public.payouts po
    where po.provider_id = p_provider_id
      and po.metadata ->> 'idempotency_key' = p_idempotency_key
    limit 1;
    if v_payout.id is not null then
      payout_id := v_payout.id;
      status := v_payout.status;
      amount_xof := v_payout.amount_xof;
      created := false;
      return next;
      return;
    end if;
  end if;

  select * into v_balance from public.get_provider_balance(p_provider_id);
  if p_amount_xof > v_balance.available_xof then
    raise exception 'INSUFFICIENT_BALANCE' using errcode = 'NCH11';
  end if;

  insert into public.payouts (
    provider_id, amount_xof, status, payment_provider, requested_by, metadata
  ) values (
    p_provider_id, p_amount_xof, 'pending', coalesce(p_payment_provider, 'paydunya'),
    p_requested_by,
    case when p_idempotency_key is null then '{}'::jsonb
         else jsonb_build_object('idempotency_key', p_idempotency_key) end
  )
  returning * into v_payout;

  -- Allocate FIFO across payments with remaining provider share, accounting
  -- for refund reversals and already-committed (pending/processing/paid)
  -- payout items.
  for v_candidate in
    select
      p.id,
      p.created_at,
      (p.provider_amount_xof
        + coalesce((
            select sum(fl.amount_xof)
            from public.financial_ledger fl
            where fl.payment_id = p.id
              and fl.entry_type = 'provider_receivable_reversal'
          ), 0)
        - coalesce((
            select sum(pi.provider_amount_xof)
            from public.payout_items pi
            join public.payouts po on po.id = pi.payout_id
            where pi.payment_id = p.id
              and po.status in ('pending', 'processing', 'paid')
          ), 0)
      )::integer as available
    from public.payments p
    where p.provider_id = p_provider_id
      and p.status in ('succeeded', 'partially_refunded')
    order by p.created_at asc, p.id asc
  loop
    exit when v_remaining <= 0;
    if v_candidate.available > 0 then
      v_take := least(v_remaining, v_candidate.available);
      insert into public.payout_items (payout_id, payment_id, provider_amount_xof)
      values (v_payout.id, v_candidate.id, v_take);
      v_remaining := v_remaining - v_take;
    end if;
  end loop;

  if v_remaining > 0 then
    -- Raising rolls back the payout row and any items inserted above.
    raise exception 'PAYOUT_EXCEEDS_AVAILABLE' using errcode = 'NCH10';
  end if;

  payout_id := v_payout.id;
  status := v_payout.status;
  amount_xof := v_payout.amount_xof;
  created := true;
  return next;
end;
$$;

-- ---------------------------------------------------------------------------
-- Provider balance must account for refund reversals (commission/refund
-- entries reuse provider_id across accounts, so restrict to the provider
-- account). Without this, refunded amounts inflate displayed earnings and
-- the API balance check disagrees with create_payout_request's FIFO check.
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
    coalesce(sum(amount_xof) filter (
      where account = 'provider'
        and entry_type in ('provider_payable', 'provider_receivable_reversal')
    ), 0)::integer as earnings,
    coalesce(sum(-amount_xof) filter (
      where account = 'provider' and entry_type = 'payout_settled'
    ), 0)::integer as paid_out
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

-- ---------------------------------------------------------------------------
-- Review rating aggregate maintenance on delete as well as insert/update.
-- ---------------------------------------------------------------------------
create or replace function public.update_provider_rating_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.provider_profiles p
  set
    total_reviews = t.cnt,
    average_rating = t.avg_rating
  from (
    select count(*) as cnt, coalesce(round(avg(rating)::numeric, 2), 0) as avg_rating
    from public.reviews
    where provider_id = old.provider_id and is_public
  ) t
  where p.id = old.provider_id;
  return old;
end;
$$;

drop trigger if exists trg_reviews_delete_provider_rating on public.reviews;
create trigger trg_reviews_delete_provider_rating
  after delete on public.reviews
  for each row execute function public.update_provider_rating_on_delete();

-- Update existing aggregate trigger function so updates that move a review
-- between providers recalculate correctly too (defensive; provider never
-- changes through the API).
create or replace function public.update_provider_rating()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.provider_profiles p
  set
    total_reviews = t.cnt,
    average_rating = t.avg_rating
  from (
    select count(*) as cnt, coalesce(round(avg(rating)::numeric, 2), 0) as avg_rating
    from public.reviews
    where provider_id = new.provider_id and is_public
  ) t
  where p.id = new.provider_id;
  if tg_op = 'UPDATE' and old.provider_id is distinct from new.provider_id then
    update public.provider_profiles p
    set
      total_reviews = t.cnt,
      average_rating = t.avg_rating
    from (
      select count(*) as cnt, coalesce(round(avg(rating)::numeric, 2), 0) as avg_rating
      from public.reviews
      where provider_id = old.provider_id and is_public
    ) t
    where p.id = old.provider_id;
  end if;
  return new;
end;
$$;
