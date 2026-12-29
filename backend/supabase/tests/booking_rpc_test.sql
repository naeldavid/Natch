-- Booking RPC tests: create_booking_with_capacity_check + compute_available_slots.
-- Run after migrations on a database with the auth shim.
-- Exits non-zero on any failure.

\set ON_ERROR_STOP on

create temporary table if not exists rpc_results (name text, passed boolean);
truncate rpc_results;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'customer1@test.sn'),
  ('22222222-2222-2222-2222-222222222222', 'customer2@test.sn'),
  ('33333333-3333-3333-3333-333333333333', 'provider1@test.sn')
on conflict do nothing;

insert into public.users (id, email, role) values
  ('11111111-1111-1111-1111-111111111111', 'customer1@test.sn', 'customer'),
  ('22222222-2222-2222-2222-222222222222', 'customer2@test.sn', 'customer'),
  ('33333333-3333-3333-3333-333333333333', 'provider1@test.sn', 'provider')
on conflict do nothing;

insert into public.provider_profiles (id, user_id, business_name, verification_status,
                                      slot_duration_minutes, max_concurrent_bookings)
values ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333',
        'Services Propre Plus', 'verified', 60, 1)
on conflict do nothing;

-- Weekly availability: Monday..Friday 08:00-12:00
insert into public.provider_availability (provider_id, day_of_week, start_time, end_time)
select 'aaaaaaaa-0000-0000-0000-000000000001', d, time '08:00', time '12:00'
from generate_series(0, 4) d
on conflict do nothing;

insert into public.services (id, provider_id, category_id, title_fr, description_fr,
                             base_price_xof, estimated_duration_minutes, moderation_status, is_active)
values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select id from public.categories where slug = 'menage-domicile'),
   'Ménage complet appartement',
   'Prestation de ménage complète pour appartement jusqu''à 3 chambres.',
   15000, 120, 'approved', true),
  ('cccccccc-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select id from public.categories where slug = 'menage-domicile'),
   'Service brouillon non visible',
   'Ce service est encore un brouillon et ne doit pas être réservable par les clients.',
   5000, 60, 'draft', true)
on conflict do nothing;

insert into public.service_packages (id, service_id, name_fr, price_xof, duration_minutes, is_active)
values ('bbbbb001-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001',
        'Pack confort', 5000, 180, true)
on conflict do nothing;

insert into public.service_add_ons (id, service_id, name_fr, price_xof, is_active)
values
  ('cccccc01-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'Repassage inclus', 3000, true),
  ('cccccc02-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 'Vitres', 2000, true)
on conflict do nothing;

insert into public.service_locations (service_id, location_type, travel_fee_xof, is_primary)
values ('cccccccc-0000-0000-0000-000000000001', 'provider_travels', 1000, true)
on conflict do nothing;

do $$
declare
  v_booking uuid;
  v_total integer;
  v_duration interval;
  v_slots integer;
  v_blocked boolean;
  -- Next Monday strictly in the future (date_trunc('week') is Monday-based)
  v_next_monday date := (date_trunc('week', current_date) + interval '7 days')::date;
  v_slot_tz timestamptz;
begin
  -- R01: basic booking priced server-side from catalog
  -- base 15000 + travel 1000 = 16000 (no package, no add-ons); duration 120 min
  v_slot_tz := (v_next_monday + time '09:00') at time zone 'Africa/Dakar';
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    v_slot_tz,
    '{}', '{}', '{"city":"Dakar"}'::jsonb, 'Merci', null
  );

  select total_amount_xof,
         scheduled_end_at - scheduled_start_at
    into v_total, v_duration
  from public.bookings where id = v_booking;

  insert into rpc_results values ('R01 booking created', v_booking is not null);
  insert into rpc_results values ('R02 total = base + travel (16000)', v_total = 16000);
  insert into rpc_results values ('R03 duration = service estimate (120 min)',
    extract(epoch from v_duration) / 60 = 120);

  -- R04: booking number generated
  insert into rpc_results values (
    'R04 booking number generated (NCH-YYYY-n)',
    (select booking_number from public.bookings where id = v_booking) like 'NCH-%-%');

  -- R05: status history row created
  insert into rpc_results values ('R05 status history recorded',
    exists (select 1 from public.booking_status_history
            where booking_id = v_booking and to_status = 'pending'));

  -- R06: idempotent create + replay (Wednesday 09:00 slot, fresh key)
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    ((v_next_monday + 2) + time '09:00') at time zone 'Africa/Dakar',
    '{}', '{}', null, null, 'idem-key-1'
  );
  insert into rpc_results values ('R06 idempotent create returns booking', v_booking is not null);
  declare
    v_booking_first uuid := v_booking;
  begin
    v_booking := public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      ((v_next_monday + 2) + time '09:00') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, 'idem-key-1'
    );
    -- R07: replay returns the SAME booking, no duplicate row
    insert into rpc_results values ('R07 idempotent replay returns same booking',
      v_booking = v_booking_first);
    insert into rpc_results values ('R07b idempotent replay does not duplicate',
      (select count(*) from public.bookings where idempotency_key = 'idem-key-1') = 1);
  end;

  -- R08: overlapping booking rejected (capacity = 1)
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '22222222-2222-2222-2222-222222222222',
      v_slot_tz + interval '30 minutes', '{}', '{}', null, null, null);
    insert into rpc_results values ('R08 overlapping booking rejected', false);
  exception when sqlstate 'NCH04' then
    insert into rpc_results values ('R08 overlapping booking rejected (SLOT_UNAVAILABLE)',
      true);
  end;

  -- R09: package + add-ons priced correctly
  -- base 15000 + package 5000 + add-ons (3000+2000) + travel 1000 = 26000; duration 180 (package)
  -- Tuesday 09:00-12:00 fits the 08:00-12:00 window and has no conflicts.
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '22222222-2222-2222-2222-222222222222',
    ((v_next_monday + 1) + time '09:00') at time zone 'Africa/Dakar',
    array['bbbbb001-0000-0000-0000-000000000001']::uuid[],
    array['cccccc01-0000-0000-0000-000000000001', 'cccccc02-0000-0000-0000-000000000002']::uuid[],
    null, null, 'pkg-key-1'
  );
  select total_amount_xof into v_total from public.bookings where id = v_booking;
  insert into rpc_results values ('R09 package + add-ons priced (26000)', v_total = 26000);
  insert into rpc_results values ('R10 selected options snapshotted',
    (select count(*) from public.booking_selected_options where booking_id = v_booking) = 3);

  -- R11: draft service not bookable
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000009',
      '11111111-1111-1111-1111-111111111111',
      (v_next_monday + time '10:00') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, null);
    insert into rpc_results values ('R11 draft service not bookable', false);
  exception when sqlstate 'NCH01' then
    insert into rpc_results values ('R11 draft service not bookable', true);
  end;

  -- R12: unavailable date blocks booking
  insert into public.provider_unavailable_dates (provider_id, start_date, end_date, reason)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v_next_monday + 7, v_next_monday + 7, 'Congés');
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      ((v_next_monday + 7) + time '09:00') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, null);
    insert into rpc_results values ('R12 unavailable date blocks booking', false);
  exception when sqlstate 'NCH05' then
    insert into rpc_results values ('R12 unavailable date blocks booking', true);
  end;

  -- R13: compute_available_slots respects weekly windows
  select count(*) into v_slots
  from public.compute_available_slots(
    'aaaaaaaa-0000-0000-0000-000000000001',
    v_next_monday, v_next_monday + 4);
  -- Mon-Fri 08:00-12:00 with 60-min slots = 4 slots/day * 5 days = 20,
  -- minus slots overlapping the 3 existing bookings (R01 09:00-11:00 blocks
  -- 09,10 on Monday; R09 is 14:00 outside window; idempotent replay no new)
  insert into rpc_results values ('R13 slots generated within weekly windows', v_slots > 0 and v_slots <= 20);

  -- R14: slots exclude booked overlapping times on Monday
  insert into rpc_results values ('R14 booked slots excluded',
    not exists (
      select 1 from public.compute_available_slots(
        'aaaaaaaa-0000-0000-0000-000000000001', v_next_monday, v_next_monday)
      where slot_start = ((v_next_monday + time '09:00') at time zone 'Africa/Dakar')
    ));

  -- R15: capacity=2 allows two overlapping bookings
  update public.provider_profiles
  set max_concurrent_bookings = 2
  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  begin
    v_booking := public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      (v_next_monday + time '09:30') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, 'cap2-a');
    -- 09:30 overlaps R01 (09:00-11:00): 1 existing < capacity 2 -> allowed
    insert into rpc_results values ('R15 capacity 2 allows overlapping booking', v_booking is not null);
  exception when raise_exception then
    insert into rpc_results values ('R15 capacity 2 allows overlapping booking', false);
  end;

  -- R16: booking outside working hours rejected
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      ((v_next_monday + 14) + time '20:00') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, null);
    insert into rpc_results values ('R16 outside working hours rejected', false);
  exception when sqlstate 'NCH06' then
    insert into rpc_results values ('R16 outside working hours rejected', true);
  end;

  -- R17: booking on a day without weekly window rejected (Saturday)
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      ((v_next_monday + 5) + time '09:00') at time zone 'Africa/Dakar',
      '{}', '{}', null, null, null);
    insert into rpc_results values ('R17 day without weekly window rejected', false);
  exception when sqlstate 'NCH06' then
    insert into rpc_results values ('R17 day without weekly window rejected', true);
  end;
end;
$$;

select name, case when passed then 'PASS' else 'FAIL' end as result
from rpc_results order by name;

select case when count(*) filter (where not passed) = 0
       then 'ALL RPC TESTS PASSED'
       else count(*) filter (where not passed) || ' RPC TEST(S) FAILED' end as summary
from rpc_results;

do $$
declare v_failures integer;
begin
  select count(*) into v_failures from rpc_results where not passed;
  if v_failures > 0 then
    raise exception 'RPC test failures: %', v_failures;
  end if;
end;
$$;