-- 1. Track practice submissions, timing, wrong attempts, and idempotency
alter table public.contest_submissions
  add column if not exists is_practice boolean not null default false,
  add column if not exists time_taken_seconds integer,
  add column if not exists wrong_attempts integer not null default 0,
  add column if not exists request_id text;

-- Index for practice submission queries
create index if not exists idx_contest_submissions_practice
  on public.contest_submissions(is_practice, attempt_id, question_id);

-- Index for idempotency lookup by request_id
create index if not exists idx_contest_submissions_request_id
  on public.contest_submissions(request_id)
  where request_id is not null;

-- 2. Track current dynamic CP on contest_questions
alter table public.contest_questions
  add column if not exists dynamic_cp integer check (dynamic_cp >= 0);