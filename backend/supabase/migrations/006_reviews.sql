-- Migration 006: Reviews

-- Reviews
create table public.reviews (
  id uuid default uuid_generate_v4() primary key,
  booking_id uuid references public.bookings(id) on delete cascade not null unique,
  customer_id uuid references public.users(id) on delete cascade not null,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  service_id uuid references public.services(id) on delete cascade not null,
  rating integer not null check (rating >= 1 and rating <= 5),
  title_fr text,
  comment_fr text,
  is_public boolean default true,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.reviews enable row level security;

-- RLS Policies
create policy "Public reviews are viewable by everyone" on public.reviews
  for select using (is_public = true);

create policy "Customers can create reviews" on public.reviews
  for insert with check (auth.uid() = customer_id);

create policy "Customers can update their own reviews" on public.reviews
  for update using (auth.uid() = customer_id);

create policy "Customers can delete their own reviews" on public.reviews
  for delete using (auth.uid() = customer_id);

-- Indexes
create index idx_reviews_booking on public.reviews(booking_id);
create index idx_reviews_customer on public.reviews(customer_id);
create index idx_reviews_provider on public.reviews(provider_id);
create index idx_reviews_service on public.reviews(service_id);
create index idx_reviews_rating on public.reviews(rating);
