-- Migration 20261029000000: Add problem_submissions table
--
-- This table was missing from the Supabase schema — it only existed in the
-- legacy Prisma/SQLite migration. The submit route at
-- src/app/api/problems/[id]/submit/route.ts inserts into this table, so without
-- it every submission fails with "Göndərilmə yenilənməyi saxlamaq olmadı."
--
-- Mirrors the Prisma schema (prisma/schema.prisma:402) but using Supabase
-- Postgres types (uuid, timestamptz) and Row Level Security.

-- ---------------------------------------------------------------------------
-- problem_submissions — student answer submissions for Problemset questions
-- ---------------------------------------------------------------------------
create table if not exists public.problem_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  answer text,
  verdict text not null,
  score real,
  xp_awarded integer not null default 0,
  submitted_at timestamptz not null default now()
);

create index if not exists idx_problem_submissions_user_id
  on public.problem_submissions(user_id);
create index if not exists idx_problem_submissions_question_id
  on public.problem_submissions(question_id);
create index if not exists idx_problem_submissions_verdict
  on public.problem_submissions(verdict);
create index if not exists idx_problem_submissions_user_submitted
  on public.problem_submissions(user_id, submitted_at);
create index if not exists idx_problem_submissions_question_submitted
  on public.problem_submissions(question_id, submitted_at);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.problem_submissions enable row level security;

-- Users can insert their own submissions
create policy "Users can insert their own problem submissions"
  on public.problem_submissions for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Users can read their own submissions
create policy "Users can view their own problem submissions"
  on public.problem_submissions for select
  to authenticated
  using (auth.uid() = user_id);

-- Admins can read all submissions
create policy "Admins can read all problem submissions"
  on public.problem_submissions for select
  to authenticated
  using (public.is_admin());

-- Expose only the operations required by signed-in users. RLS above limits
-- rows to the owner, while service_role is used only by trusted server code.
revoke all on table public.problem_submissions from anon, authenticated;
grant select, insert on table public.problem_submissions to authenticated;
grant all on table public.problem_submissions to service_role;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Reversible (DOWN) migration
-- ---------------------------------------------------------------------------
-- drop policy if exists "Users can insert their own problem submissions" on public.problem_submissions;
-- drop policy if exists "Users can view their own problem submissions" on public.problem_submissions;
-- drop policy if exists "Admins can read all problem submissions" on public.problem_submissions;
-- drop table if exists public.problem_submissions;
