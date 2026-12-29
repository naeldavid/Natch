-- Migration 0008: Reviews, provider responses and review reports

create table public.reviews (
  id uuid primary key default uuid_generate_v4(),
  booking_id uuid not null unique references public.bookings (id),
  customer_id uuid not null references public.users (id),
  provider_id uuid not null references public.provider_profiles (id),
  service_id uuid not null references public.services (id),
  rating integer not null check (rating between 1 and 5),
  title_fr text check (title_fr is null or char_length(title_fr) <= 120),
  comment_fr text check (comment_fr is null or char_length(comment_fr) <= 2000),
  -- Provider public response
  provider_response text check (provider_response is null or char_length(provider_response) <= 1000),
  responded_at timestamptz,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.review_reports (
  id uuid primary key default uuid_generate_v4(),
  review_id uuid not null references public.reviews (id) on delete cascade,
  reporter_id uuid not null references public.users (id),
  reason text not null check (reason in ('inappropriate', 'spam', 'fake', 'harassment', 'other')),
  details text,
  status text not null default 'pending' check (status in ('pending', 'actioned', 'dismissed')),
  resolved_by uuid references public.users (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (review_id, reporter_id)
);

create trigger trg_reviews_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Maintain provider rating aggregates when reviews are inserted.
-- (Deletes/reports do not remove rating in v1; moderation hides reviews.)
-- ---------------------------------------------------------------------------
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
  return new;
end;
$$;

create trigger trg_reviews_update_provider_rating
  after insert or update of rating, is_public on public.reviews
  for each row execute function public.update_provider_rating();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.reviews enable row level security;
alter table public.review_reports enable row level security;

create policy "reviews_select_public" on public.reviews
  for select using (is_public or public.is_admin());

create policy "review_reports_insert_own" on public.review_reports
  for insert with check (reporter_id = auth.uid());

create policy "review_reports_select_own_or_admin" on public.review_reports
  for select using (reporter_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_reviews_provider on public.reviews (provider_id);
create index idx_reviews_service on public.reviews (service_id);
create index idx_reviews_customer on public.reviews (customer_id);
create index idx_reviews_rating on public.reviews (rating);
create index idx_review_reports_review on public.review_reports (review_id);