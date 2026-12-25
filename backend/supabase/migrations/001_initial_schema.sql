-- Migration 001: Initial schema - Users, Roles, and Profiles
-- This migration creates the core user management tables

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Users table (extends Supabase auth.users)
create table public.users (
  id uuid references auth.users not null primary key,
  email text unique not null,
  role text not null check (role in ('customer', 'provider', 'admin')) default 'customer',
  password_hash text,
  phone text,
  phone_verified boolean default false,
  email_verified boolean default false,
  apple_user_id text unique,
  is_active boolean default true,
  deleted_at timestamp with time zone,
  last_login_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- User profiles
create table public.user_profiles (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null,
  first_name text,
  last_name text,
  avatar_url text,
  date_of_birth date,
  gender text,
  notification_preferences jsonb default '{}'::jsonb,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now(),
  unique(user_id)
);

-- Booking addresses
create table public.booking_addresses (
  id uuid default uuid_generate_v4() primary key,
  user_id uuid references public.users(id) on delete cascade not null,
  label text,
  recipient_name text,
  phone text,
  address_line_1 text not null,
  address_line_2 text,
  city text not null,
  region text,
  postal_code text,
  country text default 'SN',
  latitude double precision,
  longitude double precision,
  is_default boolean default false,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable Row Level Security
alter table public.users enable row level security;
alter table public.user_profiles enable row level security;
alter table public.booking_addresses enable row level security;

-- RLS Policies for users
create policy "Users can view their own profile" on public.users
  for select using (auth.uid() = id);

create policy "Users can update their own profile" on public.users
  for update using (auth.uid() = id);

-- RLS Policies for user_profiles
create policy "Users can view their own profile" on public.user_profiles
  for select using (auth.uid() = user_id);

create policy "Users can update their own profile" on public.user_profiles
  for all using (auth.uid() = user_id);

-- RLS Policies for booking_addresses
create policy "Users can manage their own addresses" on public.booking_addresses
  for all using (auth.uid() = user_id);

-- Indexes
create index idx_users_email on public.users(email);
create index idx_users_role on public.users(role);
create index idx_booking_addresses_user_id on public.booking_addresses(user_id);
