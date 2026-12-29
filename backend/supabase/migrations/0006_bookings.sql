-- Migration 0006: Bookings, selected options, status history, slot generation
-- and the atomic booking-creation RPC (double-booking protection).

create sequence if not exists public.booking_number_seq start 1000;

create table public.bookings (
  id uuid primary key default uuid_generate_v4(),
  booking_number text not null unique,
  service_id uuid not null references public.services (id),
  customer_id uuid not null references public.users (id),
  provider_id uuid not null references public.provider_profiles (id),

  -- Lifecycle:
  -- pending    -> awaiting provider decision
  -- accepted   -> provider accepted, awaiting customer payment
  -- rejected   -> provider declined
  -- confirmed  -> paid and scheduled
  -- in_progress-> service being performed
  -- completed  -> service finished
  -- cancelled  -> cancelled by customer or provider
  -- refunded   -> cancelled and refunded
  -- disputed   -> under dispute resolution
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected', 'confirmed',
                      'in_progress', 'completed', 'cancelled', 'refunded', 'disputed')),

  scheduled_start_at timestamptz not null,
  scheduled_end_at timestamptz not null,
  actual_start_at timestamptz,
  actual_end_at timestamptz,

  -- Address snapshot (booking_addresses row may be deleted later)
  address_snapshot jsonb,

  customer_notes text,
  provider_notes text,
  cancellation_reason text,
  cancelled_by uuid references public.users (id),
  cancelled_at timestamptz,
  rejection_reason text,
  accepted_at timestamptz,
  confirmed_at timestamptz,
  completed_at timestamptz,

  -- Server-computed price snapshot at creation time (integer XOF).
  -- The commission rate is captured on the payment, not here.
  base_price_xof integer not null check (base_price_xof >= 0),
  packages_price_xof integer not null default 0 check (packages_price_xof >= 0),
  add_ons_price_xof integer not null default 0 check (add_ons_price_xof >= 0),
  travel_fee_xof integer not null default 0 check (travel_fee_xof >= 0),
  total_amount_xof integer not null check (total_amount_xof > 0),

  payment_expires_at timestamptz,
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  check (scheduled_end_at > scheduled_start_at)
);

-- Selected packages / add-ons with price and name snapshots
create table public.booking_selected_options (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  option_type text not null check (option_type in ('package', 'add_on')),
  option_id uuid not null,
  name_fr_snapshot text not null,
  price_xof_snapshot integer not null check (price_xof_snapshot >= 0),
  created_at timestamptz not null default now()
);

-- Append-only status transition history
create table public.booking_status_history (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  from_status text,
  to_status text not null,
  changed_by uuid references public.users (id),
  changed_by_role text check (changed_by_role in ('customer', 'provider', 'admin', 'system')),
  reason text,
  created_at timestamptz not null default now()
);

create trigger trg_bookings_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- Booking numbers: NCH-<year>-<sequence>
create or replace function public.generate_booking_number()
returns trigger
language plpgsql
as $$
begin
  if new.booking_number is null or new.booking_number = '' then
    new.booking_number := 'NCH-' || to_char(now(), 'YYYY') || '-' ||
      nextval('public.booking_number_seq');
  end if;
  return new;
end;
$$;

create trigger trg_bookings_number
  before insert on public.bookings
  for each row execute function public.generate_booking_number();

-- Append-only history guard
create trigger trg_booking_status_history_immutable
  before update or delete on public.booking_status_history
  for each row execute function public.protect_immutable();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- All booking writes go through the backend (service role) so that pricing,
-- availability and status transitions are always validated server-side.
-- ---------------------------------------------------------------------------
alter table public.bookings enable row level security;
alter table public.booking_selected_options enable row level security;
alter table public.booking_status_history enable row level security;

create policy "bookings_select_participants" on public.bookings
  for select using (
    customer_id = auth.uid()
    or public.user_id_for_provider(provider_id) = auth.uid()
    or public.is_admin()
  );

create policy "booking_options_select_participants" on public.booking_selected_options
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and (b.customer_id = auth.uid()
             or public.user_id_for_provider(b.provider_id) = auth.uid()
             or public.is_admin())
    )
  );

create policy "booking_history_select_participants" on public.booking_status_history
  for select using (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id
        and (b.customer_id = auth.uid()
             or public.user_id_for_provider(b.provider_id) = auth.uid()
             or public.is_admin())
    )
  );

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_bookings_customer on public.bookings (customer_id);
create index idx_bookings_provider on public.bookings (provider_id);
create index idx_bookings_status on public.bookings (status);
create index idx_bookings_scheduled_start on public.bookings (scheduled_start_at);
create index idx_bookings_provider_status_time
  on public.bookings (provider_id, status, scheduled_start_at);
create index idx_booking_options_booking on public.booking_selected_options (booking_id);
create index idx_booking_history_booking on public.booking_status_history (booking_id);

-- ---------------------------------------------------------------------------
-- increment_completed_bookings(provider_id)
-- Maintains the denormalised provider counter when a booking completes.
-- ---------------------------------------------------------------------------
create or replace function public.increment_completed_bookings(p_provider_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.provider_profiles
  set total_completed_bookings = total_completed_bookings + 1
  where id = p_provider_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- compute_available_slots(provider_id, date_from, date_to)
-- Candidate slot start/end times honoring weekly windows, unavailable dates,
-- existing bookings and the provider capacity.
-- ---------------------------------------------------------------------------
create or replace function public.compute_available_slots(
  p_provider_id uuid,
  p_date_from date,
  p_date_to date
)
returns table (slot_start timestamptz, slot_end timestamptz)
language sql
stable
as $$
with cfg as (
  select slot_duration_minutes, max_concurrent_bookings
  from public.provider_profiles
  where id = p_provider_id
),
days as (
  select generate_series(p_date_from, p_date_to, interval '1 day')::date as d
),
windows as (
  select
    d.d,
    wa.start_time,
    wa.end_time
  from days d
  join public.provider_availability wa
    on wa.provider_id = p_provider_id
   and wa.is_active
   -- 0=Monday..6=Sunday  <=>  isodow 1..7 (Monday=1)
   and wa.day_of_week = extract(isodow from d.d)::integer - 1
  where not exists (
    select 1
    from public.provider_unavailable_dates ud
    where ud.provider_id = p_provider_id
      and d.d between ud.start_date and ud.end_date
  )
),
generated as (
  select
    ((w.d + w.start_time) at time zone 'Africa/Dakar')
      + make_interval(mins => (n * c.slot_duration_minutes)) as slot_start,
    c.slot_duration_minutes
  from windows w
  cross join cfg c
  cross join lateral generate_series(
    0,
    greatest(0,
      (extract(epoch from (w.end_time - w.start_time))::integer / 60)
      - c.slot_duration_minutes),
    c.slot_duration_minutes
  ) n
),
filtered as (
  select g.slot_start
  from generated g
  where g.slot_start > now()
    and (
      select count(*)
      from public.bookings b
      where b.provider_id = p_provider_id
        and b.status in ('pending', 'accepted', 'confirmed', 'in_progress')
        and tstzrange(b.scheduled_start_at, b.scheduled_end_at) &&
            tstzrange(g.slot_start,
                      g.slot_start + make_interval(mins => g.slot_duration_minutes))
    ) < (select max_concurrent_bookings from cfg)
)
select
  f.slot_start,
  f.slot_start + make_interval(mins => (select slot_duration_minutes from cfg))
from filtered f
order by f.slot_start;
$$;

-- ---------------------------------------------------------------------------
-- create_booking_with_capacity_check(...)
-- Atomic booking creation: takes a transaction-level advisory lock on the
-- provider, re-verifies capacity/overlap, prices the booking from catalog
-- data (never from client input) and inserts booking + options + history.
-- Returns the created booking id. Raises on conflict.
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
  v_existing bookings;
  v_conflict_count integer;
begin
  -- Idempotent replay
  if p_idempotency_key is not null then
    select b.id into v_booking_id
    from public.bookings b
    where b.idempotency_key = p_idempotency_key
      and b.customer_id = p_customer_id;
    if v_booking_id is not null then
      return v_booking_id;
    end if;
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

  -- Duration: package duration overrides service default when a package is chosen
  if array_length(p_package_ids, 1) is not null then
    select coalesce(sum(sp.duration_minutes), 0)
      into v_duration_min
    from public.service_packages sp
    where sp.id = any (p_package_ids)
      and sp.service_id = p_service_id
      and sp.is_active;

    if v_duration_min = 0 then
      select coalesce(sum(sp.duration_minutes), 0)
        into v_duration_min
      from public.service_packages sp
      where sp.id = any (p_package_ids)
        and sp.is_active;
      if v_duration_min = 0 then
        raise exception 'PACKAGE_NOT_AVAILABLE' using errcode = 'NCH03';
      end if;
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
  -- provider's active weekly windows for that local weekday (never trust the
  -- client to have picked a slot from compute_available_slots).
  if not exists (
    select 1
    from public.provider_availability wa
    where wa.provider_id = v_provider.id
      and wa.is_active
      and wa.day_of_week =
          extract(isodow from (p_scheduled_start at time zone 'Africa/Dakar'))::integer - 1
      and (p_scheduled_start at time zone 'Africa/Dakar')::time >= wa.start_time
      and (v_slot_end at time zone 'Africa/Dakar')::time <= wa.end_time
  ) then
    raise exception 'OUTSIDE_WORKING_HOURS' using errcode = 'NCH06';
  end if;

  -- Price server-side from catalog
  select base_price_xof into v_base_price
  from public.services
  where id = p_service_id;

  select coalesce(sum(sp.price_xof), 0) into v_packages_price
  from public.service_packages sp
  where sp.id = any (p_package_ids)
    and sp.service_id = p_service_id
    and sp.is_active;

  select coalesce(sum(sa.price_xof), 0) into v_addons_price
  from public.service_add_ons sa
  where sa.id = any (p_add_on_ids)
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
  where sp.id = any (p_package_ids);

  insert into public.booking_selected_options (booking_id, option_type, option_id, name_fr_snapshot, price_xof_snapshot)
  select v_booking_id, 'add_on', sa.id, sa.name_fr, sa.price_xof
  from public.service_add_ons sa
  where sa.id = any (p_add_on_ids);

  insert into public.booking_status_history (booking_id, from_status, to_status, changed_by, changed_by_role)
  values (v_booking_id, null, 'pending', p_customer_id, 'customer');

  return v_booking_id;
end;
$$;