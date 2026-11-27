-- Migration 005: Categories table
-- Used for topic/resource-type/level categorization across resources and questions

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  type text not null, -- TOPIC, RESOURCE_TYPE, LEVEL, etc.
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_categories_name on public.categories(name);
create index idx_categories_type on public.categories(type);
create index idx_categories_is_active on public.categories(is_active);

alter table public.categories enable row level security;

-- Everyone can read active categories
create policy "Active categories are viewable by everyone"
  on public.categories for select
  using (is_active = true);

-- Admins can manage all categories
create policy "Admins can manage categories"
  on public.categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- Updated-at trigger
create trigger update_categories_updated_at
  before update on public.categories
  for each row
  execute function public.update_updated_at_column();
