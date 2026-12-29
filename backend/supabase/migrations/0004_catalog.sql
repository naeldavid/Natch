-- Migration 0004: Catalog — categories (with subcategories), services,
-- service images, packages, add-ons and locations.

-- Hierarchical categories: parent_id null => top-level category,
-- otherwise subcategory.
create table public.categories (
  id uuid primary key default uuid_generate_v4(),
  parent_id uuid references public.categories (id) on delete cascade,
  name_fr text not null,
  slug text not null,
  description_fr text,
  icon text,
  image_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (parent_id, slug),
  unique (slug)
);

-- Pricing models:
--  fixed          : one price for the whole service
--  hourly         : base_price is the hourly rate
--  starting_from  : price is a starting point, finalized with the provider
create table public.services (
  id uuid primary key default uuid_generate_v4(),
  provider_id uuid not null references public.provider_profiles (id) on delete cascade,
  category_id uuid not null references public.categories (id),
  title_fr text not null check (char_length(title_fr) between 3 and 120),
  description_fr text not null check (char_length(description_fr) >= 20),
  pricing_model text not null default 'fixed'
    check (pricing_model in ('fixed', 'hourly', 'starting_from')),
  base_price_xof integer not null check (base_price_xof > 0),
  currency text not null default 'XOF',
  estimated_duration_minutes integer check (estimated_duration_minutes is null or estimated_duration_minutes > 0),
  -- Moderation lifecycle
  moderation_status text not null default 'draft'
    check (moderation_status in ('draft', 'pending_review', 'approved', 'rejected', 'suspended')),
  moderation_note text,
  submitted_for_review_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.users (id),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  view_count integer not null default 0,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_images (
  id uuid primary key default uuid_generate_v4(),
  service_id uuid not null references public.services (id) on delete cascade,
  image_url text not null,
  alt_text_fr text,
  is_primary boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

-- Optional packages (bundled offer with its own price and duration)
create table public.service_packages (
  id uuid primary key default uuid_generate_v4(),
  service_id uuid not null references public.services (id) on delete cascade,
  name_fr text not null,
  description_fr text,
  price_xof integer not null check (price_xof > 0),
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Optional add-ons (extras that can be combined with a booking)
create table public.service_add_ons (
  id uuid primary key default uuid_generate_v4(),
  service_id uuid not null references public.services (id) on delete cascade,
  name_fr text not null,
  description_fr text,
  price_xof integer not null default 0 check (price_xof >= 0),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.service_locations (
  id uuid primary key default uuid_generate_v4(),
  service_id uuid not null references public.services (id) on delete cascade,
  location_type text not null
    check (location_type in ('provider_travels', 'customer_visits', 'remote', 'specific_address')),
  address_line_1 text,
  address_line_2 text,
  city text,
  region text,
  country text not null default 'SN',
  latitude double precision,
  longitude double precision,
  travel_fee_xof integer not null default 0 check (travel_fee_xof >= 0),
  max_travel_distance_km double precision,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger trg_categories_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

create trigger trg_services_updated_at
  before update on public.services
  for each row execute function public.set_updated_at();

create trigger trg_service_packages_updated_at
  before update on public.service_packages
  for each row execute function public.set_updated_at();

create trigger trg_service_add_ons_updated_at
  before update on public.service_add_ons
  for each row execute function public.set_updated_at();

create trigger trg_service_locations_updated_at
  before update on public.service_locations
  for each row execute function public.set_updated_at();

-- Only one primary image per service
create unique index idx_service_images_primary
  on public.service_images (service_id)
  where is_primary;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Public discovery reads approved+active services through the API (anon key).
-- Direct authenticated reads: owner (any status) or admin.
-- All writes go through the backend service role.
-- ---------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.services enable row level security;
alter table public.service_images enable row level security;
alter table public.service_packages enable row level security;
alter table public.service_add_ons enable row level security;
alter table public.service_locations enable row level security;

create policy "categories_select_active" on public.categories
  for select using (is_active or public.is_admin());

create policy "services_select_public_approved" on public.services
  for select using (
    deleted_at is null
    and is_active
    and moderation_status = 'approved'
  );

create policy "services_select_owner_or_admin" on public.services
  for select using (
    public.user_id_for_provider(provider_id) = auth.uid()
    or public.is_admin()
  );

create policy "service_images_select_public" on public.service_images
  for select using (true);

create policy "service_packages_select_public" on public.service_packages
  for select using (is_active or public.is_admin());

create policy "service_add_ons_select_public" on public.service_add_ons
  for select using (is_active or public.is_admin());

create policy "service_locations_select_public" on public.service_locations
  for select using (true);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index idx_categories_parent on public.categories (parent_id);
create index idx_categories_active_sort on public.categories (is_active, sort_order);
create index idx_services_provider on public.services (provider_id);
create index idx_services_category on public.services (category_id);
create index idx_services_moderation on public.services (moderation_status);
create index idx_services_featured on public.services (is_featured) where is_featured;
create index idx_services_price on public.services (base_price_xof);
create index idx_services_search on public.services
  using gin (to_tsvector('french', coalesce(title_fr, '')));
create index idx_service_images_service on public.service_images (service_id);
create index idx_service_packages_service on public.service_packages (service_id);
create index idx_service_add_ons_service on public.service_add_ons (service_id);
create index idx_service_locations_service on public.service_locations (service_id);