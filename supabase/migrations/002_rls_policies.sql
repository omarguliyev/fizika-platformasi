-- Migration 002: Row Level Security policies
-- Least-privilege access model for RFO Fizika Platform

-- ---------------------------------------------------------------------------
-- Enable RLS on all tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.questions enable row level security;
alter table public.question_choices enable row level security;
alter table public.question_solutions enable row level security;
alter table public.problem_sets enable row level security;
alter table public.problem_set_questions enable row level security;
alter table public.resources enable row level security;
alter table public.contests enable row level security;
alter table public.contest_questions enable row level security;
alter table public.contest_attempts enable row level security;
alter table public.contest_submissions enable row level security;
alter table public.bookmarks enable row level security;
alter table public.user_progress enable row level security;

-- ---------------------------------------------------------------------------
-- Helper: is_admin() — checks if the authenticated user has admin role
-- We store admin status in profiles; a separate admin_roles table could be added later.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean as $$
declare
  rec record;
begin
  select into rec role from public.profiles where id = auth.uid();
  return rec.role = 'admin';
end;
$$ language plpgsql security definer;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
-- Public can read all profiles
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

-- Users can update their own profile
create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Users can insert their own profile (triggered on signup)
create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Admins can manage all profiles
create policy "Admins can manage all profiles"
  on public.profiles for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- questions (public fields only — correct answers/solutions are in question_solutions)
-- ---------------------------------------------------------------------------
-- Everyone can read published questions
create policy "Published questions are viewable by everyone"
  on public.questions for select
  using (is_published = true);

-- Authenticated users can read published questions (same as above, explicit)
create policy "Authenticated users can read published questions"
  on public.questions for select
  using (auth.role() = 'authenticated' and is_published = true);

-- Admins can manage all questions
create policy "Admins can manage all questions"
  on public.questions for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- question_choices
-- ---------------------------------------------------------------------------
create policy "Question choices are viewable by everyone"
  on public.question_choices for select
  using (true);

create policy "Admins can manage question choices"
  on public.question_choices for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- question_solutions (PROTECTED — correct answers and explanations)
-- Only admins can read or write. Students never see these directly.
-- ---------------------------------------------------------------------------
create policy "Only admins can manage question solutions"
  on public.question_solutions for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- problem_sets
-- ---------------------------------------------------------------------------
create policy "Published problem sets are viewable by everyone"
  on public.problem_sets for select
  using (is_published = true);

create policy "Admins can manage problem sets"
  on public.problem_sets for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- problem_set_questions
-- ---------------------------------------------------------------------------
create policy "Problem set questions are viewable by everyone"
  on public.problem_set_questions for select
  using (true);

create policy "Admins can manage problem set questions"
  on public.problem_set_questions for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- resources
-- ---------------------------------------------------------------------------
create policy "Published resources are viewable by everyone"
  on public.resources for select
  using (is_published = true);

create policy "Admins can manage resources"
  on public.resources for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- contests
-- ---------------------------------------------------------------------------
create policy "Published contests are viewable by everyone"
  on public.contests for select
  using (status = 'PUBLISHED');

create policy "Admins can manage contests"
  on public.contests for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- contest_questions
-- ---------------------------------------------------------------------------
create policy "Contest questions are viewable by everyone"
  on public.contest_questions for select
  using (true);

create policy "Admins can manage contest questions"
  on public.contest_questions for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- contest_attempts
-- ---------------------------------------------------------------------------
-- Users can read and manage their own attempts
create policy "Users can manage their own contest attempts"
  on public.contest_attempts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Admins can read all attempts
create policy "Admins can read all contest attempts"
  on public.contest_attempts for select
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- contest_submissions
-- ---------------------------------------------------------------------------
-- Users can manage submissions for their own attempts
create policy "Users can manage submissions for their own attempts"
  on public.contest_submissions for all
  using (
    exists (
      select 1 from public.contest_attempts
      where id = attempt_id and user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.contest_attempts
      where id = attempt_id and user_id = auth.uid()
    )
  );

-- Admins can read all submissions
create policy "Admins can read all contest submissions"
  on public.contest_submissions for select
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- bookmarks
-- ---------------------------------------------------------------------------
create policy "Users can manage their own bookmarks"
  on public.bookmarks for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Admins can read all bookmarks"
  on public.bookmarks for select
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- user_progress
-- ---------------------------------------------------------------------------
create policy "Users can manage their own progress"
  on public.user_progress for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Admins can read all user progress"
  on public.user_progress for select
  using (public.is_admin());
