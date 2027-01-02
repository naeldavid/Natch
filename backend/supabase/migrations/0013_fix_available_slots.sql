-- ---------------------------------------------------------------------------
-- Fix compute_available_slots candidate generation.
--
-- 0006 passed `slot_duration_minutes` as the `generate_series` step AND
-- multiplied the generated value by the duration again. The step already
-- yields minute offsets (0, duration, 2*duration, ...), so every candidate
-- after the first window start was pushed hours or days outside the weekly
-- availability window. Slots must be generated every `slot_duration_minutes`
-- inside the window only.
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
      + make_interval(mins => n) as slot_start,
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
