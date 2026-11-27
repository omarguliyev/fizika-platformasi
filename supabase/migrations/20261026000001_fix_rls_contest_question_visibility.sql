-- Migration 20261026000001: Fix RLS leak — contest questions must not be publicly visible until the contest finishes
--
-- Replaces the leaky "Published questions and contest questions are viewable" policy
-- (from 20261023062311) which exposed questions linked to ANY PUBLISHED contest
-- regardless of whether the contest has started or ended.
--
-- New rules:
--   * is_published = true → viewable by everyone (Problemset)
--   * Linked to a FINISHED contest (ends_at passed) → viewable by everyone (auto-published)
--   * Linked to a RUNNING contest → viewable only by enrolled participants (contest room)
--   * Linked to an UPCOMING/DRAFT contest → NOT viewable (except admins)
--   * Admins can manage all questions

-- ---------------------------------------------------------------------------
-- Drop the leaky policies created by earlier migrations
-- ---------------------------------------------------------------------------
drop policy if exists "Published questions and contest questions are viewable" on public.questions;
drop policy if exists "Published questions are viewable by everyone" on public.questions;
drop policy if exists "Authenticated users can read published questions" on public.questions;

drop policy if exists "Published contest questions are viewable" on public.contest_questions;
drop policy if exists "Contest questions are viewable by everyone" on public.contest_questions;

-- ---------------------------------------------------------------------------
-- questions: public visibility rules
-- ---------------------------------------------------------------------------
-- Published questions are viewable by everyone
create policy "Published questions are viewable by everyone"
  on public.questions for select
  using (is_published = true);

-- Questions from finished contests are auto-published to the Problemset
create policy "Finished contest questions are viewable by everyone"
  on public.questions for select
  using (
    exists (
      select 1
      from public.contest_questions cq
      join public.contests c on c.id = cq.contest_id
      where cq.question_id = questions.id
        and c.status = 'PUBLISHED'
        and c.ends_at is not null
        and c.ends_at <= now()
    )
  );

-- Questions from running contests are viewable only by enrolled participants
create policy "Running contest questions are viewable by enrolled participants"
  on public.questions for select
  using (
    exists (
      select 1
      from public.contest_questions cq
      join public.contests c on c.id = cq.contest_id
      join public.contest_attempts ca on ca.contest_id = c.id
      where cq.question_id = questions.id
        and c.status = 'PUBLISHED'
        and c.starts_at is not null
        and c.starts_at <= now()
        and (c.ends_at is null or c.ends_at > now())
        and ca.user_id = auth.uid()
        and ca.status = 'in_progress'
    )
  );

-- Admins can manage all questions
create policy "Admins can manage all questions"
  on public.questions for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- contest_questions: visibility rules
-- ---------------------------------------------------------------------------
-- Finished contest questions are viewable by everyone
create policy "Finished contest questions are viewable by everyone"
  on public.contest_questions for select
  using (
    exists (
      select 1
      from public.contests c
      where c.id = contest_id
        and c.status = 'PUBLISHED'
        and c.ends_at is not null
        and c.ends_at <= now()
    )
  );

-- Running contest questions are viewable only by enrolled participants
create policy "Running contest questions are viewable by enrolled participants"
  on public.contest_questions for select
  using (
    exists (
      select 1
      from public.contests c
      join public.contest_attempts ca on ca.contest_id = c.id
      where c.id = contest_id
        and c.status = 'PUBLISHED'
        and c.starts_at is not null
        and c.starts_at <= now()
        and (c.ends_at is null or c.ends_at > now())
        and ca.user_id = auth.uid()
        and ca.status = 'in_progress'
    )
  );

-- Admins can manage contest questions
create policy "Admins can manage contest questions"
  on public.contest_questions for all
  using (public.is_admin())
  with check (public.is_admin());
