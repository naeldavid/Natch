-- Migration 003: Service categories, services, and related tables

-- Service categories (hierarchical)
create table public.categories (
  id uuid default uuid_generate_v4() primary key,
  name_fr text not null,
  slug text unique not null,
  description_fr text,
  parent_category_id uuid references public.categories(id),
  is_active boolean default true,
  sort_order integer default 0,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Services
create table public.services (
  id uuid default uuid_generate_v4() primary key,
  provider_id uuid references public.provider_profiles(id) on delete cascade not null,
  category_id uuid references public.categories(id) not null,
  subcategory_id uuid references public.categories(id),
  title_fr text not null,
  description_fr text not null,
  pricing_model text not null check (pricing_model in ('fixed', 'hourly', 'starting_from', 'custom_quote')) default 'fixed',
  base_price_xof integer not null,
  hourly_rate_xof integer,
  estimated_duration_minutes integer,
  is_active boolean default true,
  is_featured boolean default false,
  view_count integer default 0,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Service options (add-ons)
create table public.service_options (
  id uuid default uuid_generate_v4() primary key,
  service_id uuid references public.services(id) on delete cascade not null,
  name_fr text not null,
  description_fr text,
  additional_price_xof integer not null default 0,
  is_required boolean default false,
  display_order integer default 0,
  created_at timestamp with time zone default now()
);

-- Service locations
create table public.service_locations (
  id uuid default uuid_generate_v4() primary key,
  service_id uuid references public.services(id) on delete cascade not null,
  location_type text not null check (location_type in ('provider_travels', 'customer_visits', 'remote', 'specific_address')),
  address_line_1 text,
  address_line_2 text,
  city text,
  region text,
  postal_code text,
  country text default 'SN',
  latitude double precision,
  longitude double precision,
  travel_fee_xof integer default 0,
  max_travel_distance_km double precision,
  is_primary boolean default false,
  created_at timestamp with time zone default now()
);

-- Service images
create table public.service_images (
  id uuid default uuid_generate_v4() primary key,
  service_id uuid references public.services(id) on delete cascade not null,
  image_url text not null,
  is_primary boolean default false,
  display_order integer default 0,
  created_at timestamp with time zone default now()
);

-- Enable RLS
alter table public.categories enable row level security;
alter table public.services enable row level security;
alter table public.service_options enable row level security;
alter table public.service_locations enable row level security;
alter table public.service_images enable row level security;

-- RLS Policies
create policy "Categories are viewable by everyone" on public.categories
  for select using (true);

create policy "Services are viewable by everyone" on public.services
  for select using (is_active = true);

create policy "Providers can manage their own services" on public.services
  for all using (auth.uid() = (select user_id from provider_profiles where id = provider_id));

create policy "Service options viewable by everyone" on public.service_options
  for select using (true);

create policy "Service locations viewable by everyone" on public.service_locations
  for select using (true);

create policy "Service images viewable by everyone" on public.service_images
  for select using (true);

-- Indexes
create index idx_categories_parent on public.categories(parent_category_id);
create index idx_categories_active on public.categories(is_active);
create index idx_services_provider on public.services(provider_id);
create index idx_services_category on public.services(category_id);
create index idx_services_active on public.services(is_active);
create index idx_services_featured on public.services(is_featured);
create index idx_service_options_service on public.service_options(service_id);
create index idx_service_locations_service on public.service_locations(service_id);
create index idx_service_images_service on public.service_images(service_id);
