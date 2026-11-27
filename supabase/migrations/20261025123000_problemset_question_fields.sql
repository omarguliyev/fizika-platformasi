-- Migration 20261025123000: Add Problemset source/level fields to questions
--
-- Adds columns to the questions table so Problemset can filter, attribute,
-- and surface individual questions independently of contests and past papers.
-- New columns:
--   level              — JUNIOR / SENIOR / BOTH difficulty band for Problemset
--   source_type        — original | contest | past_paper
--   source_contest_id  — optional link to the contest the question came from
--   source_past_paper_id — optional link to the past-paper resource
--   source_year        — year of the source contest / past paper
--   source_problem_number — problem number within the source
--
-- This migration is reversible: run the DOWN section to drop the added columns.

-- ---------------------------------------------------------------------------
-- questions.level — Junior / Senior / BOTH band for Problemset filtering
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists level text
    check (level in ('JUNIOR', 'SENIOR', 'BOTH'));

create index if not exists idx_questions_level on public.questions(level);

-- ---------------------------------------------------------------------------
-- questions.source_type — where the question originates
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists source_type text
    check (source_type in ('original', 'contest', 'past_paper'));

create index if not exists idx_questions_source_type on public.questions(source_type);

-- ---------------------------------------------------------------------------
-- questions.source_contest_id — optional link to a contest
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists source_contest_id uuid
    references public.contests(id) on delete set null;

create index if not exists idx_questions_source_contest_id on public.questions(source_contest_id);

-- ---------------------------------------------------------------------------
-- questions.source_past_paper_id — optional link to a past-paper resource
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists source_past_paper_id uuid
    references public.resources(id) on delete set null;

create index if not exists idx_questions_source_past_paper_id on public.questions(source_past_paper_id);

-- ---------------------------------------------------------------------------
-- questions.source_year — year of the source contest / past paper
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists source_year integer;

create index if not exists idx_questions_source_year on public.questions(source_year);

-- ---------------------------------------------------------------------------
-- questions.source_problem_number — problem number within the source
-- ---------------------------------------------------------------------------
alter table public.questions
  add column if not exists source_problem_number text;

create index if not exists idx_questions_source_problem_number on public.questions(source_problem_number);

-- ---------------------------------------------------------------------------
-- increment_user_xp RPC — award XP to a user for solving a Problemset question
-- ---------------------------------------------------------------------------
create or replace function public.increment_user_xp(
  p_user_id uuid,
  p_xp integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_xp < 1 then
    return;
  end if;

  update public.profiles
  set xp = xp + p_xp
  where id = p_user_id;
end;
$$;

revoke all on function public.increment_user_xp(uuid, integer) from public;
grant execute on function public.increment_user_xp(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   drop index if exists public.idx_questions_source_problem_number;
--   drop index if exists public.idx_questions_source_year;
--   drop index if exists public.idx_questions_source_past_paper_id;
--   drop index if exists public.idx_questions_source_contest_id;
--   drop index if exists public.idx_questions_source_type;
--   drop index if exists public.idx_questions_level;
--   drop function if exists public.increment_user_xp(uuid, integer);
--   alter table public.questions
--     drop column if exists source_problem_number,
--     drop column if exists source_year,
--     drop column if exists source_past_paper_id,
--     drop column if exists source_contest_id,
--     drop column if exists source_type,
--     drop column if exists level;
