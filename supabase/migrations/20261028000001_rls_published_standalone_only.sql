-- Migration 20261028000001: Restrict public question visibility to standalone published questions
--
-- Narrows the "Published questions are viewable by everyone" RLS policy on
-- public.questions so only STANDALONE (non-contest) published questions are
-- publicly visible on the Problemset (/problems).
--
-- Public / non-admin visibility rule after this migration:
--   * is_published = true AND source_contest_id IS NULL
--       → viewable by everyone (Problemset).   [requirement A]
--   * Linked to a FINISHED contest (ends_at passed)
--       → viewable by everyone (kept policy 2, auto-published after contest ends). [requirement B]
--   * Linked to a RUNNING contest
--       → viewable only by enrolled participants (kept policy 3). [requirement B]
--   * Linked to an UPCOMING / DRAFT contest
--       → not viewable (admins only). [requirement B]
--
-- This enforces the visibility rule:
--   (A) standalone published questions appear immediately;
--   (B) contest questions only after the contest ends.
--
-- The "Running contest questions are viewable by enrolled participants" policy
-- is intentionally KEPT. The contest room reads question statements from the
-- `questions` table through contest_questions
-- (src/app/contests/[id]/page.tsx:27), so enrolled participants must remain
-- able to read running-contest question rows during the contest.
--
-- The trigger publish_finished_contest_questions() (sets is_published = true
-- when a contest finishes) works alongside policy 2; policy 2 does not require
-- is_published = true, so finished-contest questions become visible even if
-- the trigger has not yet run.

-- ---------------------------------------------------------------------------
-- Drop the overly broad policy created by 20261026000001 (and 002).
-- ---------------------------------------------------------------------------
drop policy if exists "Published questions are viewable by everyone" on public.questions;

-- ---------------------------------------------------------------------------
-- Replaced policy: standalone published questions only.
-- ---------------------------------------------------------------------------
create policy "Published questions are viewable by everyone"
  on public.questions for select
  using (is_published = true and source_contest_id is null);

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   drop policy if exists "Published questions are viewable by everyone" on public.questions;
--   create policy "Published questions are viewable by everyone"
--     on public.questions for select
--     using (is_published = true);
