-- RLS smoke tests for Natch (local Postgres with Supabase-style auth shim).
--
-- Prerequisites:
--   createdb natch_test
--   psql -d natch_test -f supabase/tests/setup_auth_shim.sql
--   for f in supabase/migrations/0*.sql; do psql -d natch_test -v ON_ERROR_STOP=1 -f "$f"; done
--   psql -d natch_test -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke_test.sql
--
-- The script creates an `authenticated` role (like Supabase) and runs each
-- check under that role so RLS policies are actually enforced. Fixtures are
-- inserted as the owner (simulating the service role, which bypasses RLS).
-- Exits non-zero if any assertion fails.

\set ON_ERROR_STOP on

-- ---------------------------------------------------------------------------
-- Simulated authenticated role (grants are intentionally broad: RLS is the
-- boundary under test, exactly like PostgREST + RLS in production).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin nosuperuser noinherit;
  end if;
end;
$$;

grant usage on schema public to authenticated;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.provider_id_for_user(uuid) to authenticated;
grant execute on function public.user_id_for_provider(uuid) to authenticated;
grant execute on function public.compute_available_slots(uuid, date, date) to authenticated;
grant execute on function public.get_provider_balance(uuid) to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

create temporary table if not exists test_results (name text, passed boolean);
truncate test_results;
-- The test harness records results while sometimes running as `authenticated`
grant select, insert, update, delete on test_results to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (as owner = service-role equivalent)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'customer1@test.sn'),
  ('22222222-2222-2222-2222-222222222222', 'customer2@test.sn'),
  ('33333333-3333-3333-3333-333333333333', 'provider1@test.sn'),
  ('44444444-4444-4444-4444-444444444444', 'provider2@test.sn'),
  ('55555555-5555-5555-5555-555555555555', 'admin@test.sn')
on conflict do nothing;

insert into public.users (id, email, role) values
  ('11111111-1111-1111-1111-111111111111', 'customer1@test.sn', 'customer'),
  ('22222222-2222-2222-2222-222222222222', 'customer2@test.sn', 'customer'),
  ('33333333-3333-3333-3333-333333333333', 'provider1@test.sn', 'provider'),
  ('44444444-4444-4444-4444-444444444444', 'provider2@test.sn', 'provider'),
  ('55555555-5555-5555-5555-555555555555', 'admin@test.sn', 'admin')
on conflict do nothing;

insert into public.provider_profiles (id, user_id, business_name, verification_status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'Services Propre Plus', 'verified'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '44444444-4444-4444-4444-444444444444', 'Auto École Étoile', 'verified')
on conflict do nothing;

insert into public.services (id, provider_id, category_id, title_fr, description_fr, base_price_xof, moderation_status, is_active)
values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select id from public.categories where slug = 'menage-domicile'),
   'Ménage complet appartement',
   'Prestation de ménage complète pour appartement jusqu''à 3 chambres.',
   15000, 'approved', true),
  ('cccccccc-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002',
   (select id from public.categories where slug = 'cours-langues'),
   'Cours de anglais particuliers',
   'Cours de anglais particuliers pour enfants et adultes, débutants et avancés.',
   10000, 'draft', true),
  ('cccccccc-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
   (select id from public.categories where slug = 'menage-domicile'),
   'Grand ménage de printemps',
   'Prestation de grand ménage de printemps pour maison complète, toutes pièces.',
   25000, 'draft', true)
on conflict do nothing;

-- (Immutability fixtures are inserted further down, after bookings exist.)

insert into public.bookings (id, service_id, customer_id, provider_id, scheduled_start_at, scheduled_end_at,
                             base_price_xof, total_amount_xof, status)
values
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
   now() + interval '3 days', now() + interval '4 days', 15000, 15000, 'pending')
on conflict do nothing;

insert into public.payments (id, booking_id, customer_id, provider_id, status, amount_xof,
                             commission_bps_snapshot, commission_amount_xof, provider_amount_xof)
values
  ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
   '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001',
   'succeeded', 15000, 1000, 1500, 13500)
on conflict do nothing;

insert into public.financial_ledger (entry_type, account, amount_xof, booking_id, payment_id, provider_id, customer_id)
select * from (values
  ('payment_captured'::text, 'customer'::text, 15000, 'dddddddd-0000-0000-0000-000000000001'::uuid, 'eeeeeeee-0000-0000-0000-000000000001'::uuid, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid, '11111111-1111-1111-1111-111111111111'::uuid),
  ('commission_allocated', 'platform', 1500, 'dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111'),
  ('provider_payable', 'provider', 13500, 'dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111')
) v(entry_type, account, amount_xof, booking_id, payment_id, provider_id, customer_id)
where not exists (select 1 from public.financial_ledger);

-- Fixture rows for immutability tests (triggers fire per row)
insert into public.booking_status_history (booking_id, from_status, to_status, changed_by_role)
select 'dddddddd-0000-0000-0000-000000000001', null, 'pending', 'customer'
where not exists (select 1 from public.booking_status_history);

insert into public.admin_audit_logs (actor_id, actor_role, action, resource_type, resource_id)
select '55555555-5555-5555-5555-555555555555', 'admin', 'test.seed', 'system', 'seed'
where not exists (select 1 from public.admin_audit_logs);

-- ---------------------------------------------------------------------------
-- Helpers: count rows visible to a given user under RLS
-- ---------------------------------------------------------------------------
create or replace function pg_temp.visible_count(p_user uuid, p_table text)
returns integer
language plpgsql
security invoker
as $$
declare v integer;
begin
  if p_table not in ('bookings', 'payments', 'financial_ledger', 'services') then
    raise exception 'invalid table %', p_table;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
  execute format('select count(*) from public.%I', p_table) into v;
  reset role;
  return v;
end;
$$;

grant execute on function pg_temp.visible_count(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Assertions
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
  v_text text;
  v_rows integer;
begin
  -- Bookings visibility
  insert into test_results values ('T01 customer1 sees own booking', pg_temp.visible_count('11111111-1111-1111-1111-111111111111', 'bookings') = 1);
  insert into test_results values ('T02 customer2 sees no bookings', pg_temp.visible_count('22222222-2222-2222-2222-222222222222', 'bookings') = 0);
  insert into test_results values ('T03 provider1 sees own booking', pg_temp.visible_count('33333333-3333-3333-3333-333333333333', 'bookings') = 1);
  insert into test_results values ('T04 provider2 sees no bookings', pg_temp.visible_count('44444444-4444-4444-4444-444444444444', 'bookings') = 0);
  insert into test_results values ('T05 admin sees all bookings', pg_temp.visible_count('55555555-5555-5555-5555-555555555555', 'bookings') = 1);

  -- Services visibility:
  --   cccc001 = provider1 approved (public), cccc002 = provider2 draft,
  --   cccc003 = provider1 draft (owner-only)
  insert into test_results values ('T06 customer1 sees only approved services', pg_temp.visible_count('11111111-1111-1111-1111-111111111111', 'services') = 1);
  -- provider2 sees: cccc001 (public approved) + cccc002 (own draft) but NOT cccc003
  insert into test_results values ('T07 provider2 sees public + own, not other''s draft',
    pg_temp.visible_count('44444444-4444-4444-4444-444444444444', 'services') = 2);
  -- provider1 sees: cccc001 + cccc003 (own, any status) but NOT cccc002
  insert into test_results values ('T08 provider1 sees own services incl. draft',
    pg_temp.visible_count('33333333-3333-3333-3333-333333333333', 'services') = 2);

  -- Payments visibility
  insert into test_results values ('T09 customer1 sees own payment', pg_temp.visible_count('11111111-1111-1111-1111-111111111111', 'payments') = 1);
  insert into test_results values ('T10 customer2 sees no payments', pg_temp.visible_count('22222222-2222-2222-2222-222222222222', 'payments') = 0);
  insert into test_results values ('T11 provider1 sees own payment', pg_temp.visible_count('33333333-3333-3333-3333-333333333333', 'payments') = 1);

  -- Ledger visibility
  insert into test_results values ('T12 provider1 sees own ledger (1 provider row)', pg_temp.visible_count('33333333-3333-3333-3333-333333333333', 'financial_ledger') = 1);
  insert into test_results values ('T13 provider2 sees no ledger', pg_temp.visible_count('44444444-4444-4444-4444-444444444444', 'financial_ledger') = 0);
  insert into test_results values ('T14 customer1 sees own customer ledger row', pg_temp.visible_count('11111111-1111-1111-1111-111111111111', 'financial_ledger') = 1);
  insert into test_results values ('T15 admin sees all ledger', pg_temp.visible_count('55555555-5555-5555-5555-555555555555', 'financial_ledger') = 3);

  -- Platform config readable (non-secret), not writable by customers
  perform set_config('request.jwt.claims',
    '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
  execute 'set role authenticated';
  execute 'select count(*) from public.platform_config' into v_count;
  insert into test_results values ('T16 non-secret platform config readable', v_count > 0);
  update public.platform_config set config_value = '{"value": 0}'::jsonb
  where config_key = 'payments_enabled';
  get diagnostics v_rows = row_count;
  insert into test_results values ('T17 customer cannot modify platform config', v_rows = 0);
  reset role;

  -- Role escalation blocked
  perform set_config('request.jwt.claims',
    '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
  execute 'set role authenticated';
  update public.users set role = 'admin' where id = '11111111-1111-1111-1111-111111111111';
  reset role;
  select role into v_text from public.users where id = '11111111-1111-1111-1111-111111111111';
  insert into test_results values ('T18 customer cannot escalate own role', v_text = 'customer');

  -- Direct booking insert blocked (backend RPC only)
  perform set_config('request.jwt.claims',
    '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', false);
  begin
    execute 'set role authenticated';
    insert into public.bookings (service_id, customer_id, provider_id,
      scheduled_start_at, scheduled_end_at, base_price_xof, total_amount_xof)
    values ('cccccccc-0000-0000-0000-000000000001',
            '11111111-1111-1111-1111-111111111111',
            'aaaaaaaa-0000-0000-0000-000000000001',
            now() + interval '10 days', now() + interval '11 days', 1, 1);
    reset role;
    insert into test_results values ('T19 customer cannot insert booking directly', false);
  exception when insufficient_privilege or raise_exception then
    reset role;
    insert into test_results values ('T19 customer cannot insert booking directly', true);
  end;

  -- Financial invariants (as owner/service role — triggers must still block)
  begin
    update public.financial_ledger set amount_xof = 1 where account = 'platform';
    insert into test_results values ('T20 ledger immutable vs UPDATE', false);
  exception when raise_exception then
    insert into test_results values ('T20 ledger immutable vs UPDATE', true);
  end;

  begin
    delete from public.financial_ledger;
    insert into test_results values ('T21 ledger immutable vs DELETE', false);
  exception when raise_exception then
    insert into test_results values ('T21 ledger immutable vs DELETE', true);
  end;

  begin
    delete from public.booking_status_history;
    insert into test_results values ('T22 booking history immutable', false);
  exception when raise_exception then
    insert into test_results values ('T22 booking history immutable', true);
  end;

  begin
    update public.admin_audit_logs set action = 'x' where id = id;
    insert into test_results values ('T23 audit log immutable', false);
  exception when raise_exception then
    insert into test_results values ('T23 audit log immutable', true);
  end;

  -- Payment split invariant
  begin
    insert into public.payments (booking_id, customer_id, provider_id, status,
      amount_xof, commission_amount_xof, provider_amount_xof)
    values ('dddddddd-0000-0000-0000-000000000001',
            '11111111-1111-1111-1111-111111111111',
            'aaaaaaaa-0000-0000-0000-000000000001',
            'succeeded', 10000, 1000, 8000);
    insert into test_results values ('T24 payment split invariant enforced', false);
  exception when check_violation then
    insert into test_results values ('T24 payment split invariant enforced', true);
  end;

  -- Provider balance
  select available_xof into v_count from public.get_provider_balance('aaaaaaaa-0000-0000-0000-000000000001');
  insert into test_results values ('T25 provider balance = 13500 XOF', v_count = 13500);

  -- Commission unset: no global_commission_bps row exists
  select count(*) into v_count from public.platform_config where config_key = 'global_commission_bps';
  insert into test_results values ('T26 global commission unset by default', v_count = 0);

  perform set_config('request.jwt.claims', '', false);
end;
$$;

select name,
       case when passed then 'PASS' else 'FAIL' end as result
from test_results
order by name;

select case when count(*) filter (where not passed) = 0
       then 'ALL RLS TESTS PASSED'
       else count(*) filter (where not passed) || ' RLS TEST(S) FAILED'
       end as summary
from test_results;

do $$
declare v_failures integer;
begin
  select count(*) into v_failures from test_results where not passed;
  if v_failures > 0 then
    raise exception 'RLS test failures: %', v_failures;
  end if;
end;
$$;