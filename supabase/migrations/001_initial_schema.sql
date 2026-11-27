-- Migration 001: Initial schema for RFO Fizika Platform
-- Supabase Postgres database design
--
-- This schema replaces the previous Prisma/SQLite schema.
-- All tables use uuid primary keys and timestamptz timestamps.
-- Row Level Security is enabled on all tables (see 002_rls_policies.sql).

-- ---------------------------------------------------------------------------
-- Enable extensions
-- ---------------------------------------------------------------------------
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles — public profile metadata linked to Supabase Auth user IDs
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  level text check (level in ('JUNIOR', 'SENIOR', 'BOTH')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- questions — structured physics questions (public fields only)
-- Correct answers and solutions live in question_solutions (protected table)
-- ---------------------------------------------------------------------------
create table public.questions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  statement text not null,                 -- Azerbaijani question statement
  topic text not null,
  subtopic text,
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  question_type text not null check (question_type in ('multiple_choice', 'written', 'numerical')),
  image_url text,                          -- optional diagram
  pdf_url text,                            -- optional PDF attachment
  source text,                             -- e.g. RFO year or "original"
  is_published boolean not null default false,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_questions_topic on public.questions(topic);
create index idx_questions_difficulty on public.questions(difficulty);
create index idx_questions_question_type on public.questions(question_type);
create index idx_questions_is_published on public.questions(is_published);
create index idx_questions_created_by on public.questions(created_by);

-- ---------------------------------------------------------------------------
-- question_choices — answer choices for multiple-choice questions
-- The is_correct flag is intentionally NOT here; it lives in question_solutions
-- ---------------------------------------------------------------------------
create table public.question_choices (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  text text not null,
  "order" integer not null default 0,
  created_at timestamptz not null default now()
);

create index idx_question_choices_question_id on public.question_choices(question_id);

-- ---------------------------------------------------------------------------
-- question_solutions — protected answer keys and explanations
-- NOT readable by students before they are permitted to see them
-- ---------------------------------------------------------------------------
create table public.question_solutions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null unique references public.questions(id) on delete cascade,
  correct_answer text not null,            -- correct answer text
  solution text,                           -- detailed explanation (KaTeX/LaTeX)
  correct_choice_id uuid references public.question_choices(id), -- for multiple choice
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- problem_sets — ordered collections of questions
-- ---------------------------------------------------------------------------
create table public.problem_sets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  topic text,
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  author_id uuid references auth.users(id),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_problem_sets_topic on public.problem_sets(topic);
create index idx_problem_sets_is_published on public.problem_sets(is_published);
create index idx_problem_sets_author_id on public.problem_sets(author_id);

-- ---------------------------------------------------------------------------
-- problem_set_questions — ordered associations between problem sets and questions
-- ---------------------------------------------------------------------------
create table public.problem_set_questions (
  id uuid primary key default gen_random_uuid(),
  problem_set_id uuid not null references public.problem_sets(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  "order" integer not null default 0,
  created_at timestamptz not null default now(),
  unique (problem_set_id, question_id),
  unique (problem_set_id, "order")
);

create index idx_problem_set_questions_problem_set on public.problem_set_questions(problem_set_id);
create index idx_problem_set_questions_question on public.problem_set_questions(question_id);

-- ---------------------------------------------------------------------------
-- resources — educational PDFs, books, notes, past papers
-- ---------------------------------------------------------------------------
create table public.resources (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  file_url text,                          -- Supabase Storage path
  thumbnail_url text,
  category text,
  topic text,
  level text check (level in ('JUNIOR', 'SENIOR', 'BOTH')),
  resource_type text not null check (resource_type in ('BOOK', 'PDF', 'VIDEO', 'TEST', 'ARTICLE', 'OTHER', 'PAST_PAPER')),
  year integer,
  stage text,                             -- e.g. "I mərhələ", "II mərhələ", "Final"
  author_id uuid references auth.users(id),
  tags text[] not null default '{}',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_resources_category on public.resources(category);
create index idx_resources_level on public.resources(level);
create index idx_resources_resource_type on public.resources(resource_type);
create index idx_resources_year on public.resources(year);
create index idx_resources_stage on public.resources(stage);
create index idx_resources_is_published on public.resources(is_published);
create index idx_resources_author_id on public.resources(author_id);

-- ---------------------------------------------------------------------------
-- contests — contest information and schedules
-- ---------------------------------------------------------------------------
create table public.contests (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null check (status in ('DRAFT', 'PUBLISHED', 'COMPLETED')) default 'DRAFT',
  starts_at timestamptz,
  ends_at timestamptz,
  time_limit integer,                     -- minutes
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ends_after_starts check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create index idx_contests_status on public.contests(status);
create index idx_contests_starts_at on public.contests(starts_at);
create index idx_contests_ends_at on public.contests(ends_at);
create index idx_contests_created_by on public.contests(created_by);

-- ---------------------------------------------------------------------------
-- contest_questions — ordered associations between contests and questions
-- ---------------------------------------------------------------------------
create table public.contest_questions (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  "order" integer not null default 0,
  points integer not null default 1,
  created_at timestamptz not null default now(),
  unique (contest_id, question_id),
  unique (contest_id, "order")
);

create index idx_contest_questions_contest on public.contest_questions(contest_id);
create index idx_contest_questions_question on public.contest_questions(question_id);

-- ---------------------------------------------------------------------------
-- contest_attempts — student participation and attempt status
-- ---------------------------------------------------------------------------
create table public.contest_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  contest_id uuid not null references public.contests(id) on delete cascade,
  status text not null check (status in ('in_progress', 'completed')) default 'in_progress',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  score integer not null default 0,
  max_score integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_contest_attempts_user on public.contest_attempts(user_id);
create index idx_contest_attempts_contest on public.contest_attempts(contest_id);
create index idx_contest_attempts_user_contest on public.contest_attempts(user_id, contest_id);

-- ---------------------------------------------------------------------------
-- contest_submissions — submitted answers and scoring data
-- ---------------------------------------------------------------------------
create table public.contest_submissions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.contest_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  answer text,
  is_correct boolean not null default false,
  points integer not null default 0,
  submitted_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create index idx_contest_submissions_attempt on public.contest_submissions(attempt_id);
create index idx_contest_submissions_question on public.contest_submissions(question_id);

-- ---------------------------------------------------------------------------
-- bookmarks — saved questions for authenticated students
-- ---------------------------------------------------------------------------
create table public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);

create index idx_bookmarks_user on public.bookmarks(user_id);
create index idx_bookmarks_question on public.bookmarks(question_id);

-- ---------------------------------------------------------------------------
-- user_progress — progress tracking for questions
-- ---------------------------------------------------------------------------
create table public.user_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  status text not null check (status in ('started', 'completed')) default 'started',
  last_attempt_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, question_id)
);

create index idx_user_progress_user on public.user_progress(user_id);
create index idx_user_progress_question on public.user_progress(question_id);

-- ---------------------------------------------------------------------------
-- Updated-at triggers
-- ---------------------------------------------------------------------------
create or replace function public.update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- Apply updated_at trigger to tables that have an updated_at column
do $$
declare tbl text;
begin
  for tbl in (
    select tablename from pg_tables where schemaname = 'public'
      and tablename in (
        'profiles', 'questions', 'question_solutions',
        'problem_sets', 'resources', 'contests',
        'contest_attempts', 'user_progress'
      )
  ) loop
    execute format(
      'create trigger update_%I_updated_at before update on public.%I for each row execute function public.update_updated_at_column();',
      tbl, tbl
    );
  end loop;
end $$;
