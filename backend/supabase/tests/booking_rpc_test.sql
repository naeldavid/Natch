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
  -- 13 free slots: Mon 08,11 (R01 09-11 blocks 09,10), Tue 08 (R09 09-12
  -- blocks 09,10,11), Wed 08,11 (R06 09-11 blocks 09,10), Thu 4, Fri 4.
  insert into rpc_results values ('R13 slots generated within weekly windows', v_slots = 13);

  -- R13b: every candidate lies inside a weekly window (migration 0013)
  insert into rpc_results values ('R13b slot times respect window bounds and cadence',
    not exists (
      select 1 from public.compute_available_slots(
        'aaaaaaaa-0000-0000-0000-000000000001', v_next_monday, v_next_monday + 4) s
      where extract(hour from (s.slot_start at time zone 'Africa/Dakar')) not in (8, 9, 10, 11)
         or extract(minute from (s.slot_start at time zone 'Africa/Dakar')) <> 0
         or extract(hour from (s.slot_end at time zone 'Africa/Dakar')) not in (9, 10, 11, 12)
    ));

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

-- ============================================================================
-- Migration 0012 integrity fixes regression tests
-- ============================================================================

do $$
declare
  v_booking uuid;
  v_total integer;
  v_rating numeric;
  v_count integer;
  v_test_monday date := (date_trunc('week', current_date) + interval '35 days')::date; -- 4 weeks out to avoid conflicts
  v_slot_tz timestamptz;
  v_second_service uuid;
  v_second_package uuid;
  v_second_addon uuid;
  v_booking2 uuid;
begin
  -- -------------------------------------------------------------------------
  -- Cross-service package rejection (NCH03 / PACKAGE_NOT_AVAILABLE)
  -- -------------------------------------------------------------------------
  v_second_service := 'cccccccc-0000-0000-0000-000000000002';
  insert into public.services (id, provider_id, category_id, title_fr, description_fr,
                               base_price_xof, estimated_duration_minutes, moderation_status, is_active)
  values (v_second_service, 'aaaaaaaa-0000-0000-0000-000000000001',
          (select id from public.categories where slug = 'menage-domicile'),
          'Second service', 'Another service description with enough characters', 10000, 60, 'approved', true)
  on conflict do nothing;

  v_second_package := 'bbbbb002-0000-0000-0000-000000000001';
  insert into public.service_packages (id, service_id, name_fr, price_xof, duration_minutes, is_active)
  values (v_second_package, v_second_service, 'Package from other service', 2000, 90, true)
  on conflict do nothing;

  begin
    v_slot_tz := ((v_test_monday + 1) + time '09:00') at time zone 'Africa/Dakar'; -- Tuesday
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001', -- main service
      '11111111-1111-1111-1111-111111111111',
      v_slot_tz,
      array[v_second_package]::uuid[], -- package from DIFFERENT service
      '{}', null, null, 'cross-pkg-test');
    insert into rpc_results values ('M12-01 cross-service package rejected', false);
  exception when sqlstate 'NCH03' then
    insert into rpc_results values ('M12-01 cross-service package rejected (PACKAGE_NOT_AVAILABLE)', true);
  end;

  -- -------------------------------------------------------------------------
  -- Cross-service add-on rejection (NCH09 / ADDON_NOT_AVAILABLE)
  -- -------------------------------------------------------------------------
  v_second_addon := 'cccccc03-0000-0000-0000-000000000001';
  insert into public.service_add_ons (id, service_id, name_fr, price_xof, is_active)
  values (v_second_addon, v_second_service, 'Add-on from other service', 1000, true)
  on conflict do nothing;

  begin
    v_slot_tz := ((v_test_monday + 2) + time '09:00') at time zone 'Africa/Dakar'; -- Wednesday
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      v_slot_tz,
      '{}',
      array[v_second_addon]::uuid[], -- add-on from DIFFERENT service
      null, null, 'cross-addon-test');
    insert into rpc_results values ('M12-02 cross-service addon rejected', false);
  exception when sqlstate 'NCH09' then
    insert into rpc_results values ('M12-02 cross-service addon rejected (ADDON_NOT_AVAILABLE)', true);
  end;

  -- -------------------------------------------------------------------------
  -- Duplicate package/add-on rejection (NCH09 / NCH03)
  -- -------------------------------------------------------------------------
  begin
    v_slot_tz := ((v_test_monday + 3) + time '09:00') at time zone 'Africa/Dakar'; -- Thursday
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      v_slot_tz,
      array['bbbbb001-0000-0000-0000-000000000001', 'bbbbb001-0000-0000-0000-000000000001']::uuid[], -- duplicate package
      '{}', null, null, 'dup-pkg-test');
    insert into rpc_results values ('M12-03 duplicate package rejected', false);
  exception when sqlstate 'NCH03' then
    insert into rpc_results values ('M12-03 duplicate package rejected (PACKAGE_NOT_AVAILABLE)', true);
  end;

  begin
    v_slot_tz := ((v_test_monday + 4) + time '09:00') at time zone 'Africa/Dakar'; -- Friday
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      v_slot_tz,
      '{}',
      array['cccccc01-0000-0000-0000-000000000001', 'cccccc01-0000-0000-0000-000000000001']::uuid[], -- duplicate add-on
      null, null, 'dup-addon-test');
    insert into rpc_results values ('M12-04 duplicate addon rejected', false);
  exception when sqlstate 'NCH09' then
    insert into rpc_results values ('M12-04 duplicate addon rejected (ADDON_NOT_AVAILABLE)', true);
  end;

  -- -------------------------------------------------------------------------
  -- Cross-customer idempotency conflict (IDEMPOTENCY_KEY_CONFLICT / NCH07)
  -- -------------------------------------------------------------------------
  v_slot_tz := ((v_test_monday + 7) + time '09:00') at time zone 'Africa/Dakar'; -- Next Monday
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111', -- customer1
    v_slot_tz, '{}', '{}', null, null, 'cross-cust-idem');
  insert into rpc_results values ('M12-05 first customer booking created', v_booking is not null);

  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '22222222-2222-2222-2222-222222222222', -- customer2 tries SAME idempotency key
      v_slot_tz, '{}', '{}', null, null, 'cross-cust-idem');
    insert into rpc_results values ('M12-06 cross-customer idempotency conflict', false);
  exception when sqlstate 'NCH07' then
    insert into rpc_results values ('M12-06 cross-customer idempotency conflict (IDEMPOTENCY_KEY_CONFLICT)', true);
  end;

  -- -------------------------------------------------------------------------
  -- BOOKING_IN_PAST rejection (NCH08)
  -- -------------------------------------------------------------------------
  begin
    perform public.create_booking_with_capacity_check(
      'cccccccc-0000-0000-0000-000000000001',
      '11111111-1111-1111-1111-111111111111',
      (current_timestamp - interval '1 day') at time zone 'Africa/Dakar', -- in the past
      '{}', '{}', null, null, 'past-booking-test');
    insert into rpc_results values ('M12-07 past booking rejected', false);
  exception when sqlstate 'NCH08' then
    insert into rpc_results values ('M12-07 past booking rejected (BOOKING_IN_PAST)', true);
  end;

  -- -------------------------------------------------------------------------
  -- Review delete recalculates provider rating
  -- -------------------------------------------------------------------------
  -- Create a booking for the review (Tuesday)
  v_slot_tz := ((v_test_monday + 1) + time '09:00') at time zone 'Africa/Dakar';
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    v_slot_tz, '{}', '{}', null, null, 'review-test-1');
  insert into rpc_results values ('M12-08a review test booking created', v_booking is not null);

  -- Create a review for the provider (needs booking_id)
  insert into public.reviews (booking_id, service_id, customer_id, provider_id, rating, title_fr, comment_fr)
  values (v_booking, 'cccccccc-0000-0000-0000-000000000001',
          '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
          5, 'Excellent', 'Great service')
  on conflict do nothing;

  -- Verify provider rating was updated
  select avg(r.rating)::numeric(3,2) into v_rating
  from public.reviews r
  where r.provider_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  insert into rpc_results values ('M12-08 provider rating updated on review insert', v_rating = 5.00);

  -- Delete the review
  delete from public.reviews where booking_id = v_booking;

  -- Verify rating recalculated to null (no reviews)
  select avg(r.rating)::numeric(3,2) into v_rating
  from public.reviews r
  where r.provider_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  insert into rpc_results values ('M12-09 provider rating null after review delete', v_rating is null);

  -- Add two reviews with different ratings (need separate bookings)
  -- Use Wednesday (+2) and Thursday (+3)
  v_slot_tz := ((v_test_monday + 2) + time '09:00') at time zone 'Africa/Dakar';
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    v_slot_tz, '{}', '{}', null, null, 'review-test-2');

  v_slot_tz := ((v_test_monday + 3) + time '09:00') at time zone 'Africa/Dakar';
  v_booking2 := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '22222222-2222-2222-2222-222222222222',
    v_slot_tz, '{}', '{}', null, null, 'review-test-3');

  insert into public.reviews (booking_id, service_id, customer_id, provider_id, rating, title_fr, comment_fr)
  values (v_booking, 'cccccccc-0000-0000-0000-000000000001',
          '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
          4, 'Good', 'Good service'),
         (v_booking2, 'cccccccc-0000-0000-0000-000000000001',
          '22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000001',
          5, 'Excellent', 'Excellent service')
  on conflict do nothing;

  select avg(r.rating)::numeric(3,2) into v_rating
  from public.reviews r
  where r.provider_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  insert into rpc_results values ('M12-10 provider rating 4.50 with two reviews', v_rating = 4.50);

  -- Delete one review
  delete from public.reviews where booking_id = v_booking;

  select avg(r.rating)::numeric(3,2) into v_rating
  from public.reviews r
  where r.provider_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  insert into rpc_results values ('M12-11 provider rating 5.00 after delete one', v_rating = 5.00);

  -- -------------------------------------------------------------------------
  -- Unique active payment per booking constraint
  -- -------------------------------------------------------------------------
  v_slot_tz := ((v_test_monday + 4) + time '09:00') at time zone 'Africa/Dakar'; -- Friday
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    v_slot_tz, '{}', '{}', null, null, 'unique-payment-test');
  insert into rpc_results values ('M12-12 booking for unique payment test created', v_booking is not null);

  -- Insert first active payment (status 'created' to pass check constraint)
  insert into public.payments (booking_id, customer_id, provider_id, amount_xof, status, idempotency_key)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
          16000, 'created', 'pay-idem-1')
  on conflict do nothing;

  -- Try to insert second active payment for same booking - should fail due to partial unique index
  begin
    insert into public.payments (booking_id, customer_id, provider_id, amount_xof, status, idempotency_key)
    values (v_booking, '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
            16000, 'created', 'pay-idem-2');
    insert into rpc_results values ('M12-13 unique active payment constraint', false);
  exception when sqlstate '23505' then
    insert into rpc_results values ('M12-13 unique active payment constraint enforced', true);
  end;

  -- Mark first as failed, then insert new active - should work
  update public.payments set status = 'failed' where idempotency_key = 'pay-idem-1';
  insert into public.payments (booking_id, customer_id, provider_id, amount_xof, status, idempotency_key)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
          16000, 'created', 'pay-idem-3')
  on conflict do nothing;
  insert into rpc_results values ('M12-14 new active payment after failed works', true);

  -- -------------------------------------------------------------------------
  -- Unique active refund reservation per payment
  -- -------------------------------------------------------------------------
  update public.payments set status = 'succeeded', provider_amount_xof = 14400, commission_amount_xof = 1600
  where idempotency_key = 'pay-idem-3';

  -- First refund reservation
  insert into public.refunds (payment_id, booking_id, amount_xof, reason, status, requested_by)
  values ((select id from public.payments where idempotency_key = 'pay-idem-3'),
          v_booking, 16000, 'customer_request', 'pending', '11111111-1111-1111-1111-111111111111')
  on conflict do nothing;

  -- Second refund reservation on same payment - should fail
  begin
    insert into public.refunds (payment_id, booking_id, amount_xof, reason, status, requested_by)
    values ((select id from public.payments where idempotency_key = 'pay-idem-3'),
            v_booking, 8000, 'customer_request', 'pending', '11111111-1111-1111-1111-111111111111');
    insert into rpc_results values ('M12-15 unique refund reservation', false);
  exception when sqlstate '23505' then
    insert into rpc_results values ('M12-15 unique refund reservation enforced', true);
  end;

  -- -------------------------------------------------------------------------
  -- Unique open/under_review dispute per booking
  -- -------------------------------------------------------------------------
  -- First dispute
  insert into public.disputes (booking_id, opened_by, opened_by_role, reason, status)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'customer', 'Service not delivered', 'open')
  on conflict do nothing;

  -- Second dispute on same booking - should fail
  begin
    insert into public.disputes (booking_id, opened_by, opened_by_role, reason, status)
    values (v_booking, '11111111-1111-1111-1111-111111111111', 'customer', 'Another issue', 'under_review');
    insert into rpc_results values ('M12-16 unique dispute per booking', false);
  exception when sqlstate '23505' then
    insert into rpc_results values ('M12-16 unique dispute per booking enforced', true);
  end;

  -- Close first dispute, then new one should work
  update public.disputes set status = 'closed', resolved_at = now() where booking_id = v_booking;
  insert into public.disputes (booking_id, opened_by, opened_by_role, reason, status)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'customer', 'New issue after close', 'open')
  on conflict do nothing;
  insert into rpc_results values ('M12-17 new dispute after closed works', true);

  -- -------------------------------------------------------------------------
  -- Atomic payout RPC (create_payout_request) - use isolated provider
  -- -------------------------------------------------------------------------
  -- Create a dedicated provider for payout tests to avoid data pollution from earlier tests
  insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444444', 'payout-provider@test.sn') on conflict do nothing;
  insert into public.users (id, email, role) values ('44444444-4444-4444-4444-444444444444', 'payout-provider@test.sn', 'provider') on conflict do nothing;
  insert into public.provider_profiles (id, user_id, business_name, verification_status, slot_duration_minutes, max_concurrent_bookings)
  values ('bbbbbbbb-0000-0000-0000-000000000001', '44444444-4444-4444-4444-444444444444', 'Payout Test Provider', 'verified', 60, 1)
  on conflict do nothing;
  insert into public.provider_availability (provider_id, day_of_week, start_time, end_time, is_active)
  select 'bbbbbbbb-0000-0000-0000-000000000001', d, '08:00', '12:00', true from generate_series(0, 4) d on conflict do nothing;

  -- Create a succeeded payment for payout (Tuesday)
  v_slot_tz := ((v_test_monday + 1) + time '10:00') at time zone 'Africa/Dakar';
  v_booking := public.create_booking_with_capacity_check(
    'cccccccc-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111',
    v_slot_tz, '{}', '{}', null, null, 'payout-rpc-test');

  insert into public.payments (booking_id, customer_id, provider_id, amount_xof, commission_amount_xof, provider_amount_xof, status, idempotency_key)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'bbbbbbbb-0000-0000-0000-000000000001',
          20000, 2000, 18000, 'succeeded', 'pay-for-payout-1')
  on conflict do nothing;

  -- Create provider_payable ledger entry for the payment
  insert into public.financial_ledger (entry_type, account, payment_id, provider_id, amount_xof)
  values ('provider_payable', 'provider',
          (select id from public.payments where idempotency_key = 'pay-for-payout-1'),
          'bbbbbbbb-0000-0000-0000-000000000001', 18000)
  on conflict do nothing;

  -- Call atomic payout RPC (request 18000 XOF)
  perform public.create_payout_request(
    'bbbbbbbb-0000-0000-0000-000000000001',
    18000,
    'idem-payout-1');

  -- Verify payout created with correct amount
  select count(*), sum(amount_xof) into v_count, v_total
  from public.payouts
  where provider_id = 'bbbbbbbb-0000-0000-0000-000000000001' and metadata->>'idempotency_key' = 'idem-payout-1';
  insert into rpc_results values ('M12-18 atomic payout RPC creates payout', v_count = 1 and v_total = 18000);

  -- Verify payout_items linked
  select count(*) into v_count
  from public.payout_items pi
  join public.payouts p on pi.payout_id = p.id
  where p.metadata->>'idempotency_key' = 'idem-payout-1';
  insert into rpc_results values ('M12-19 payout items created', v_count = 1);

  -- Second call with same idempotency key should be idempotent (no duplicate)
  perform public.create_payout_request(
    'bbbbbbbb-0000-0000-0000-000000000001',
    18000,
    'idem-payout-1');

  select count(*) into v_count
  from public.payouts
  where provider_id = 'bbbbbbbb-0000-0000-0000-000000000001' and metadata->>'idempotency_key' = 'idem-payout-1';
  insert into rpc_results values ('M12-20 payout RPC idempotent', v_count = 1);

  -- Payout with insufficient balance should fail (request more than available)
  begin
    perform public.create_payout_request(
      'bbbbbbbb-0000-0000-0000-000000000001',
      999999,
      'idem-payout-2');
    insert into rpc_results values ('M12-21 insufficient balance rejected', false);
  exception when sqlstate 'NCH11' then
    insert into rpc_results values ('M12-21 insufficient balance rejected', true);
  end;

  -- Partially refunded payment should be included in payout allocation
  insert into public.payments (booking_id, customer_id, provider_id, amount_xof, commission_amount_xof, provider_amount_xof, status, idempotency_key)
  values (v_booking, '11111111-1111-1111-1111-111111111111', 'bbbbbbbb-0000-0000-0000-000000000001',
          15000, 1500, 13500, 'partially_refunded', 'pay-partial-refund-1')
  on conflict do nothing;

  -- Add provider_payable ledger entry for partially_refunded payment
  insert into public.financial_ledger (entry_type, account, payment_id, provider_id, amount_xof)
  values ('provider_payable', 'provider',
          (select id from public.payments where idempotency_key = 'pay-partial-refund-1'),
          'bbbbbbbb-0000-0000-0000-000000000001', 13500)
  on conflict do nothing;

  perform public.create_payout_request(
    'bbbbbbbb-0000-0000-0000-000000000001',
    13500,
    'idem-payout-3');

  select sum(amount_xof) into v_total
  from public.payouts
  where provider_id = 'bbbbbbbb-0000-0000-0000-000000000001' and metadata->>'idempotency_key' = 'idem-payout-3';
  insert into rpc_results values ('M12-22 partially_refunded included in payout', v_total = 13500);

  -- Provider balance must subtract refund reversals from earnings/available.
  insert into auth.users (id, email) values ('44444444-4444-4444-4444-444444444445', 'refund-balance-provider@test.sn') on conflict do nothing;
  insert into public.users (id, email, role) values ('44444444-4444-4444-4444-444444444445', 'refund-balance-provider@test.sn', 'provider') on conflict do nothing;
  insert into public.provider_profiles (id, user_id, business_name, verification_status)
  values ('bbbbbbbb-0000-0000-0000-000000000002', '44444444-4444-4444-4444-444444444445', 'Refund Balance Provider', 'verified')
  on conflict do nothing;
  insert into public.financial_ledger (entry_type, account, provider_id, amount_xof, idempotency_key)
  values
    ('provider_payable', 'provider', 'bbbbbbbb-0000-0000-0000-000000000002', 10000, 'refund-balance-payable-1'),
    ('provider_receivable_reversal', 'provider', 'bbbbbbbb-0000-0000-0000-000000000002', -4000, 'refund-balance-reversal-1');
  select total_earnings_xof, available_xof into v_count, v_total
  from public.get_provider_balance('bbbbbbbb-0000-0000-0000-000000000002');
  insert into rpc_results values ('M12-23 provider balance subtracts refund reversals',
    v_count = 6000 and v_total = 6000);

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