-- Migration 20261025120000: Add category/level to contests and contest_favorites table
--
-- Adds a `level` column to the contests table (JUNIOR / SENIOR / BOTH, matching
-- the existing resources.level convention) so contests can be filtered by category.
-- Creates a `contest_favorites` table for per-user contest bookmarking with RLS
-- so users can only manage their own favorites.
--
-- This migration is reversible: run the DOWN section to drop the added objects.

-- ---------------------------------------------------------------------------
-- contests.level — category filter for contests
-- ---------------------------------------------------------------------------
alter table public.contests
  add column if not exists level text
    check (level in ('JUNIOR', 'SENIOR', 'BOTH'));

create index if not exists idx_contests_level on public.contests(level);

-- ---------------------------------------------------------------------------
-- contest_favorites — per-user contest bookmarks
-- ---------------------------------------------------------------------------
create table if not exists public.contest_favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contest_id uuid not null references public.contests(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, contest_id)
);

create index if not exists idx_contest_favorites_user on public.contest_favorites(user_id);
create index if not exists idx_contest_favorites_contest on public.contest_favorites(contest_id);

-- Updated-at trigger is not needed for contest_favorites (no updated_at column).

-- ---------------------------------------------------------------------------
-- Row Level Security for contest_favorites
-- ---------------------------------------------------------------------------
alter table public.contest_favorites enable row level security;

-- Users can manage their own favorites
create policy "Users can manage their own contest favorites"
  on public.contest_favorites for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Admins can read all favorites
create policy "Admins can read all contest favorites"
  on public.contest_favorites for select
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   alter table public.contest_favorites disable row level security;
--   drop table public.contest_favorites;
--   drop index if exists public.idx_contests_level;
--   alter table public.contests drop column if exists level;
