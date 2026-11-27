-- Migration 20261026000000: Contest lifecycle server-authoritative enforcement and auto-problemset publish
--
-- Adds:
-- 1. get_contest_effective_status() — computes Draft/Upcoming/Running/Finished from status, starts_at, ends_at
-- 2. publish_finished_contest_questions() trigger — auto-publishes finished contest questions to Problemset
-- 3. Updated RLS-friendly indexes for lifecycle queries
-- 4. contest_lifecycle_trigger — fires on contest status/starts_at/ends_at changes

-- ---------------------------------------------------------------------------
-- get_contest_effective_status — server-authoritative lifecycle computation
-- ---------------------------------------------------------------------------
create or replace function public.get_contest_effective_status(
  p_status text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_status = 'DRAFT' then 'DRAFT'
    when p_status = 'COMPLETED' then 'COMPLETED'
    when p_starts_at is not null and p_starts_at > now() then 'UPCOMING'
    when p_ends_at is not null and p_ends_at <= now() then 'FINISHED'
    else 'RUNNING'
  end;
$$;

comment on function public.get_contest_effective_status(text, timestamptz, timestamptz) is
  'Computes the effective contest lifecycle status (DRAFT/UPCOMING/RUNNING/FINISHED/COMPLETED) from stored status, starts_at, and ends_at. Server-authoritative: clients must not compute this themselves.';

-- ---------------------------------------------------------------------------
-- publish_finished_contest_questions — auto-publish finished contest questions
-- ---------------------------------------------------------------------------
create or replace function public.publish_finished_contest_questions()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_question_id uuid;
begin
  -- Only act when the contest transitions INTO the FINISHED effective state
  if (
    public.get_contest_effective_status(NEW.status, NEW.starts_at, NEW.ends_at) = 'FINISHED'
    and
    public.get_contest_effective_status(OLD.status, OLD.starts_at, OLD.ends_at) <> 'FINISHED'
  ) then
    for v_question_id in
      select cq.question_id
      from public.contest_questions cq
      where cq.contest_id = NEW.id
    loop
      update public.questions
      set is_published = true,
          source_type = 'contest',
          source_contest_id = NEW.id,
          updated_at = now()
      where id = v_question_id
        and (source_type is null or source_type = 'original');
    end loop;
  end if;

  return NEW;
end;
$$;

-- ---------------------------------------------------------------------------
-- Trigger: fire on contest lifecycle-relevant column changes
-- ---------------------------------------------------------------------------
create trigger contest_lifecycle_trigger
  after update of status, starts_at, ends_at
  on public.contests
  for each row
  execute function public.publish_finished_contest_questions();

-- ---------------------------------------------------------------------------
-- Indexes for efficient lifecycle and source-based queries
-- ---------------------------------------------------------------------------
create index if not exists idx_contests_lifecycle on public.contests(status, starts_at, ends_at);
create index if not exists idx_questions_source_contest on public.questions(source_type, source_contest_id);

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- To reverse this migration, run:
--
--   drop trigger if exists contest_lifecycle_trigger on public.contests;
--   drop function if exists public.publish_finished_contest_questions();
--   drop function if exists public.get_contest_effective_status(text, timestamptz, timestamptz);
--   drop index if exists public.idx_contests_lifecycle;
--   drop index if exists public.idx_questions_source_contest;
