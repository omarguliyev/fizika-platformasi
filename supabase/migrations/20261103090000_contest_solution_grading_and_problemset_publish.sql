-- Contest answer modes, private handwritten submissions, manual grading, and
-- idempotent scheduled publication of eligible contest questions.

alter table public.contests
  add column if not exists publish_to_problemset boolean not null default true;

alter table public.contest_questions
  add column if not exists submission_type text not null default 'open_answer'
    check (submission_type in ('multiple_choice', 'multiple_select', 'open_answer', 'solution_required')),
  add column if not exists include_in_problemset boolean not null default true,
  add column if not exists require_solution_images boolean not null default true,
  add column if not exists max_solution_images integer not null default 5
    check (max_solution_images between 1 and 10),
  add column if not exists max_solution_image_bytes integer not null default 5242880
    check (max_solution_image_bytes between 1 and 10485760),
  add column if not exists grading_rubric jsonb not null default '[]'::jsonb
    check (jsonb_typeof(grading_rubric) = 'array');

update public.contest_questions cq
set submission_type = case
  when q.question_type = 'multiple_choice' then 'multiple_choice'
  when q.question_type = 'multiple_select' then 'multiple_select'
  else 'open_answer'
end
from public.questions q
where q.id = cq.question_id
  and cq.submission_type = 'open_answer';

create table if not exists public.contest_question_choices (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null,
  question_id uuid not null,
  text text not null,
  "order" integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (contest_id, question_id)
    references public.contest_questions(contest_id, question_id) on delete cascade,
  unique (contest_id, question_id, "order")
);
alter table public.contest_question_choices enable row level security;
revoke all on table public.contest_question_choices from public, anon, authenticated;
grant select, insert, delete on table public.contest_question_choices to authenticated;
grant all on table public.contest_question_choices to service_role;
drop policy if exists "Participants and admins can read contest choices" on public.contest_question_choices;
create policy "Participants and admins can read contest choices"
  on public.contest_question_choices for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.contests c
      join public.contest_questions cq on cq.contest_id = c.id
      join public.contest_attempts a on a.contest_id = c.id
      where c.id = public.contest_question_choices.contest_id
        and cq.question_id = public.contest_question_choices.question_id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
        and c.status = 'PUBLISHED'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at > now())
    )
  );
drop policy if exists "Admins manage contest choices" on public.contest_question_choices;
create policy "Admins manage contest choices"
  on public.contest_question_choices for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.contest_question_choice_keys (
  choice_id uuid primary key references public.contest_question_choices(id) on delete cascade,
  is_correct boolean not null default false
);
alter table public.contest_question_choice_keys enable row level security;
revoke all on table public.contest_question_choice_keys from public, anon, authenticated;
grant all on table public.contest_question_choice_keys to service_role;

insert into public.contest_question_choices (
  contest_id, question_id, text, "order"
)
select cq.contest_id, cq.question_id, choice.text, choice."order"
from public.contest_questions cq
join public.questions q on q.id = cq.question_id
join public.question_choices choice on choice.question_id = q.id
where cq.submission_type in ('multiple_choice', 'multiple_select')
on conflict (contest_id, question_id, "order") do nothing;

-- Keep correct-choice flags out of the publicly readable choices table.
create table if not exists public.contest_question_answer_keys (
  contest_id uuid not null,
  question_id uuid not null,
  accepted_answers text not null,
  tolerance numeric check (tolerance is null or tolerance >= 0),
  primary key (contest_id, question_id),
  foreign key (contest_id, question_id)
    references public.contest_questions(contest_id, question_id) on delete cascade
);
alter table public.contest_question_answer_keys enable row level security;
revoke all on table public.contest_question_answer_keys from public, anon, authenticated;
grant all on table public.contest_question_answer_keys to service_role;

insert into public.contest_question_answer_keys (
  contest_id, question_id, accepted_answers, tolerance
)
select cq.contest_id,
       cq.question_id,
       coalesce(nullif(s.accepted_answers, ''), s.correct_answer),
       s.tolerance
from public.contest_questions cq
join public.question_solutions s on s.question_id = cq.question_id
where cq.submission_type = 'open_answer'
  and coalesce(nullif(s.accepted_answers, ''), s.correct_answer, '') <> ''
on conflict (contest_id, question_id) do nothing;

create table if not exists public.question_choice_keys (
  choice_id uuid primary key references public.question_choices(id) on delete cascade,
  is_correct boolean not null default false
);

do $choice_keys$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'question_choices'
      and column_name = 'is_correct'
  ) then
    execute $copy_keys$
      insert into public.question_choice_keys (choice_id, is_correct)
      select id, is_correct
      from public.question_choices
      where is_correct
      on conflict (choice_id) do update set is_correct = excluded.is_correct
    $copy_keys$;
  end if;
end;
$choice_keys$;

insert into public.contest_question_choice_keys (choice_id, is_correct)
select contest_choice.id, true
from public.contest_question_choices contest_choice
join public.question_choices question_choice
  on question_choice.question_id = contest_choice.question_id
 and question_choice."order" = contest_choice."order"
join public.question_choice_keys key
  on key.choice_id = question_choice.id
where key.is_correct
on conflict (choice_id) do update set is_correct = excluded.is_correct;

alter table public.question_choice_keys enable row level security;
revoke all on table public.question_choice_keys from public, anon, authenticated;
grant all on table public.question_choice_keys to service_role;
drop policy if exists "Admins can manage question choice keys" on public.question_choice_keys;
create policy "Admins can manage question choice keys"
  on public.question_choice_keys for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.question_choices drop column if exists is_correct;

alter table public.questions
  drop constraint if exists questions_question_type_check;
alter table public.questions
  add constraint questions_question_type_check
  check (question_type in ('multiple_choice', 'multiple_select', 'written', 'numerical'));

alter table public.contest_submissions
  add column if not exists status text not null default 'evaluated'
    check (status in ('submitted', 'under_review', 'evaluated', 'rejected')),
  add column if not exists solution_images jsonb not null default '[]'::jsonb
    check (jsonb_typeof(solution_images) = 'array'),
  add column if not exists evaluator_comment text,
  add column if not exists evaluated_by uuid references auth.users(id),
  add column if not exists evaluated_at timestamptz,
  add column if not exists rubric_scores jsonb not null default '[]'::jsonb
    check (jsonb_typeof(rubric_scores) = 'array');

create table if not exists public.contest_submission_history (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.contest_submissions(id) on delete cascade,
  attempt_id uuid not null references public.contest_attempts(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  answer text,
  solution_images jsonb not null default '[]'::jsonb
    check (jsonb_typeof(solution_images) = 'array'),
  status text not null check (status in ('submitted', 'under_review', 'evaluated', 'rejected')),
  is_correct boolean not null default false,
  points integer not null default 0 check (points >= 0),
  rubric_scores jsonb not null default '[]'::jsonb
    check (jsonb_typeof(rubric_scores) = 'array'),
  submitted_at timestamptz not null default now()
);

create index if not exists idx_contest_submission_history_latest
  on public.contest_submission_history(attempt_id, question_id, submitted_at desc);
alter table public.contest_submission_history enable row level security;
revoke all on table public.contest_submission_history from public, anon, authenticated;
grant select on table public.contest_submission_history to authenticated;
grant all on table public.contest_submission_history to service_role;
drop policy if exists "Participants and admins can read submission history" on public.contest_submission_history;
create policy "Participants and admins can read submission history"
  on public.contest_submission_history for select
  to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.contest_attempts a
      where a.id = attempt_id and a.user_id = (select auth.uid())
    )
  );
-- Private bucket: object paths are contest/user/question/random-filename.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contest-solutions',
  'contest-solutions',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Participants upload their own contest solution images" on storage.objects;
create policy "Participants upload their own contest solution images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'contest-solutions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1
      from public.contests c
      join public.contest_questions cq on cq.contest_id = c.id
      join public.contest_attempts a on a.contest_id = c.id
      where c.id::text = (storage.foldername(name))[1]
        and cq.question_id::text = (storage.foldername(name))[3]
        and cq.submission_type = 'solution_required'
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
        and c.status = 'PUBLISHED'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at > now())
    )
  );
drop policy if exists "Owners and admins can view contest solution images" on storage.objects;
create policy "Owners and admins can view contest solution images"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'contest-solutions'
    and (
      (storage.foldername(name))[2] = (select auth.uid())::text
      or public.is_admin()
    )
  );

drop policy if exists "Question choices are viewable by everyone" on public.question_choices;
create policy "Choices for released or active contest questions are viewable"
  on public.question_choices for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.questions q
      where q.id = public.question_choices.question_id and q.is_published
    )
    or exists (
      select 1
      from public.contest_questions cq
      join public.contests c on c.id = cq.contest_id
      join public.contest_attempts a on a.contest_id = c.id
      where cq.question_id = public.question_choices.question_id
        and cq.contest_id = c.id
        and a.user_id = (select auth.uid())
        and a.status = 'in_progress'
        and c.status = 'PUBLISHED'
        and (c.starts_at is null or c.starts_at <= now())
        and (c.ends_at is null or c.ends_at > now())
    )
  );

create or replace function public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_starting_xp integer;
  v_accepted_answers text;
  v_tolerance numeric;
  v_submission_type text;
  v_is_correct boolean := false;
  v_existing_correct boolean := false;
  v_participant_count integer;
  v_solved_count integer;
  v_xp_awarded integer := 0;
  v_total_xp integer;
  v_submission_id uuid;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  select c.starts_at, c.ends_at
  into v_starts_at, v_ends_at
  from public.contests c
  where c.id = p_contest_id and c.status = 'PUBLISHED';
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_starts_at is not null and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;
  if v_ends_at is not null and v_ends_at <= now() then
    raise exception 'CONTEST_ENDED' using errcode = '22023';
  end if;

  select a.id into v_attempt_id
  from public.contest_attempts a
  where a.user_id = v_user_id
    and a.contest_id = p_contest_id
    and a.status = 'in_progress'
  for update;
  if not found then
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;

  select cq.starting_xp, answer_key.accepted_answers,
         answer_key.tolerance, cq.submission_type
  into v_starting_xp, v_accepted_answers, v_tolerance, v_submission_type
  from public.contest_questions cq
  left join public.contest_question_answer_keys answer_key
    on answer_key.contest_id = cq.contest_id
   and answer_key.question_id = cq.question_id
  where cq.contest_id = p_contest_id and cq.question_id = p_question_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_submission_type = 'solution_required' then
    raise exception 'SOLUTION_UPLOAD_REQUIRED' using errcode = '22023';
  end if;

  select coalesce(s.is_correct, false) into v_existing_correct
  from public.contest_submissions s
  where s.attempt_id = v_attempt_id and s.question_id = p_question_id
  for update;
  if v_existing_correct then
    raise exception 'QUESTION_ALREADY_SOLVED' using errcode = '23505';
  end if;

  if v_submission_type in ('multiple_choice', 'multiple_select') then
    select count(*) > 0
      and count(choice.id) = count(*)
      and count(distinct choice.id) = count(*)
      and bool_and(coalesce(key.is_correct, false))
      and case
        when v_submission_type = 'multiple_choice' then count(*) = 1
        else count(*) = (
          select count(*)
          from public.contest_question_choices correct_choice
          join public.contest_question_choice_keys correct_key
            on correct_key.choice_id = correct_choice.id
          where correct_choice.contest_id = p_contest_id
            and correct_choice.question_id = p_question_id
            and correct_key.is_correct
        )
      end
    into v_is_correct
    from unnest(string_to_array(trim(p_answer), ',')) as selected(choice_id)
    left join public.contest_question_choices choice
      on choice.id::text = btrim(selected.choice_id)
     and choice.contest_id = p_contest_id
     and choice.question_id = p_question_id
    left join public.contest_question_choice_keys key
      on key.choice_id = choice.id;
  else
    v_is_correct := exists (
      select 1
      from unnest(string_to_array(coalesce(v_accepted_answers, ''), E'\n')) accepted(answer)
      where lower(normalize(regexp_replace(trim(accepted.answer), '\s+', ' ', 'g'), NFC))
          = lower(normalize(regexp_replace(trim(p_answer), '\s+', ' ', 'g'), NFC))
        or (
          trim(p_answer) ~ '^-?[0-9]+([.,][0-9]+)?$'
          and trim(accepted.answer) ~ '^-?[0-9]+([.,][0-9]+)?$'
          and abs(
            replace(trim(p_answer), ',', '.')::numeric
            - replace(trim(accepted.answer), ',', '.')::numeric
          ) <= coalesce(v_tolerance, 0)
        )
    );
  end if;

  select count(*)::integer into v_participant_count
  from public.contest_attempts a
  where a.contest_id = p_contest_id;
  select count(*)::integer into v_solved_count
  from public.contest_submissions s
  join public.contest_attempts a on a.id = s.attempt_id
  where a.contest_id = p_contest_id
    and s.question_id = p_question_id
    and s.is_correct;

  if v_is_correct then
    v_xp_awarded := greatest(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count)::numeric
        / greatest(v_participant_count, 1))::integer
    );
  end if;

  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded, status, submitted_at
  )
  values (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct, v_xp_awarded,
    v_xp_awarded, 'evaluated', now()
  )
  on conflict (attempt_id, question_id) do update
    set answer = excluded.answer,
        is_correct = excluded.is_correct,
        points = excluded.points,
        xp_awarded = excluded.xp_awarded,
        status = 'evaluated',
        solution_images = '[]'::jsonb,
        evaluator_comment = null,
        evaluated_by = null,
        evaluated_at = null,
        submitted_at = now()
  returning id into v_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points
  )
  select s.id, s.attempt_id, s.question_id, s.answer, s.status, s.is_correct, s.points
  from public.contest_submissions s
  where s.id = v_submission_id;

  if v_is_correct then
    update public.profiles p
    set xp = p.xp + v_xp_awarded
    where p.id = v_user_id
    returning p.xp into v_total_xp;
    update public.contest_attempts a
    set score = a.score + v_xp_awarded
    where a.id = v_attempt_id;
  else
    select p.xp into v_total_xp from public.profiles p where p.id = v_user_id;
  end if;

  return jsonb_build_object(
    'isCorrect', v_is_correct,
    'xpAwarded', v_xp_awarded,
    'totalXp', coalesce(v_total_xp, 0),
    'correctCount', v_solved_count + case when v_is_correct then 1 else 0 end,
    'participantCount', v_participant_count,
    'currentXp', greatest(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count
        - case when v_is_correct then 1 else 0 end)::numeric
        / greatest(v_participant_count, 1))::integer
    )
  );
end;
$function$;

revoke all on function public.submit_contest_answer(uuid, uuid, text) from public, anon;
grant execute on function public.submit_contest_answer(uuid, uuid, text) to authenticated;

drop policy if exists "Finished contest questions are viewable by everyone" on public.questions;
create policy "Eligible published contest questions are viewable by everyone"
  on public.questions for select
  using (
    is_published = true
    and exists (
      select 1
      from public.contest_questions cq
      join public.contests c on c.id = cq.contest_id
      where cq.question_id = questions.id
        and c.publish_to_problemset
        and cq.include_in_problemset
        and c.status in ('PUBLISHED', 'COMPLETED')
        and c.ends_at is not null
        and c.ends_at <= now()
    )
  );

create or replace function public.publish_eligible_contest_questions()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  with publication_state as (
    select q.id,
      exists (
        select 1
        from public.contest_questions cq
        join public.contests c on c.id = cq.contest_id
        left join public.question_solutions s on s.question_id = q.id
        where cq.question_id = q.id
          and cq.include_in_problemset
          and c.publish_to_problemset
          and c.status in ('PUBLISHED', 'COMPLETED')
          and c.ends_at is not null
          and c.ends_at <= now()
          and (
            (q.question_type in ('written', 'numerical')
              and coalesce(nullif(s.accepted_answers, ''), s.correct_answer, '') <> '')
            or
            (q.question_type in ('multiple_choice', 'multiple_select')
              and exists (
                select 1
                from public.question_choices choice
                join public.question_choice_keys key on key.choice_id = choice.id
                where choice.question_id = q.id and key.is_correct
              ))
          )
      ) as is_published
    from public.questions q
    where q.source_type = 'contest'
      and q.source_contest_id is not null
  )
  update public.questions q
  set is_published = publication_state.is_published,
      updated_at = now()
  from publication_state
  where q.id = publication_state.id
    and q.is_published is distinct from publication_state.is_published;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$function$;

revoke all on function public.publish_eligible_contest_questions() from public, anon, authenticated;

create extension if not exists pg_cron;
do $schedule$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job
  where jobname = 'publish-eligible-contest-questions'
  limit 1;
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
  perform cron.schedule(
    'publish-eligible-contest-questions',
    '* * * * *',
    'select public.publish_eligible_contest_questions();'
  );
end;
$schedule$;

create or replace function public.submit_contest_solution(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text,
  p_image_paths text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_submission_id uuid;
  v_require_images boolean;
  v_max_images integer;
  v_type text;
  v_images jsonb;
  v_old_points integer := 0;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if coalesce(array_length(p_image_paths, 1), 0) > 10 then
    raise exception 'TOO_MANY_IMAGES' using errcode = '22023';
  end if;

  select cq.submission_type, cq.require_solution_images, cq.max_solution_images
  into v_type, v_require_images, v_max_images
  from public.contest_questions cq
  join public.contests c on c.id = cq.contest_id
  where cq.contest_id = p_contest_id
    and cq.question_id = p_question_id
    and c.status = 'PUBLISHED'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at > now());
  if not found then
    raise exception 'CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_type <> 'solution_required' then
    raise exception 'QUESTION_NOT_SOLUTION_REQUIRED' using errcode = '22023';
  end if;
  if coalesce(array_length(p_image_paths, 1), 0) > v_max_images then
    raise exception 'TOO_MANY_IMAGES' using errcode = '22023';
  end if;
  if v_require_images and coalesce(array_length(p_image_paths, 1), 0) = 0 then
    raise exception 'SOLUTION_IMAGE_REQUIRED' using errcode = '22023';
  end if;
  if p_answer is not null and length(p_answer) > 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_image_paths, array[]::text[])) path
    where path not like p_contest_id::text || '/' || v_user_id::text || '/' || p_question_id::text || '/%'
  ) then
    raise exception 'INVALID_SOLUTION_IMAGE_PATH' using errcode = '42501';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_image_paths, array[]::text[])) submitted(path)
    where not exists (
      select 1
      from storage.objects stored_object
      where stored_object.bucket_id = 'contest-solutions'
        and stored_object.name = submitted.path
    )
  ) then
    raise exception 'SOLUTION_IMAGE_NOT_FOUND' using errcode = '22023';
  end if;

  select a.id into v_attempt_id
  from public.contest_attempts a
  where a.contest_id = p_contest_id
    and a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;
  if not found then
    -- Allow submissions without pre-joining the contest: create an
    -- in_progress attempt on first answer so any signed-in user can submit.
    insert into public.contest_attempts (user_id, contest_id, status)
    values (v_user_id, p_contest_id, 'in_progress')
    returning id into v_attempt_id;
  end if;

  select s.points into v_old_points
  from public.contest_submissions s
  where s.attempt_id = v_attempt_id and s.question_id = p_question_id
  for update;
  if not found then
    v_old_points := 0;
  end if;

  v_images := to_jsonb(coalesce(p_image_paths, array[]::text[]));
  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, status, solution_images, submitted_at
  )
  values (
    v_attempt_id, p_question_id, nullif(trim(coalesce(p_answer, '')), ''),
    false, 0, 'submitted', v_images, now()
  )
  on conflict (attempt_id, question_id) do update
    set answer = excluded.answer,
        is_correct = false,
        points = 0,
        status = 'submitted',
        solution_images = excluded.solution_images,
        evaluator_comment = null,
        evaluated_by = null,
        evaluated_at = null,
        submitted_at = now()
  returning id into v_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images, status, is_correct, points
  )
  values (
    v_submission_id, v_attempt_id, p_question_id,
    nullif(trim(coalesce(p_answer, '')), ''), v_images, 'submitted', false, 0
  );

  update public.contest_attempts a
  set score = greatest(0, a.score - v_old_points)
  where a.id = v_attempt_id;

  return jsonb_build_object('status', 'submitted', 'submissionId', v_submission_id);
end;
$function$;

revoke all on function public.submit_contest_solution(uuid, uuid, text, text[]) from public, anon;
grant execute on function public.submit_contest_solution(uuid, uuid, text, text[]) to authenticated;

create or replace function public.grade_contest_solution(
  p_submission_id uuid,
  p_rubric_scores jsonb,
  p_evaluator_comment text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_question_id uuid;
  v_attempt_id uuid;
  v_max_points integer;
  v_old_points integer;
  v_rubric jsonb;
  v_score bigint := 0;
  v_index integer;
  v_criterion_max numeric;
  v_criterion_score numeric;
  v_rubric_total bigint := 0;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rubric_scores) is distinct from 'array' then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;
  if p_evaluator_comment is not null and length(p_evaluator_comment) > 5000 then
    raise exception 'COMMENT_TOO_LONG' using errcode = '22023';
  end if;

  select s.attempt_id into v_attempt_id
  from public.contest_submissions s
  where s.id = p_submission_id;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND_OR_ALREADY_EVALUATED' using errcode = 'P0002';
  end if;
  perform 1
  from public.contest_attempts a
  where a.id = v_attempt_id
  for update;

  select s.question_id, s.points, cq.points, cq.grading_rubric
  into v_question_id, v_old_points, v_max_points, v_rubric
  from public.contest_submissions s
  join public.contest_attempts a on a.id = s.attempt_id
  join public.contest_questions cq on cq.contest_id = a.contest_id and cq.question_id = s.question_id
  where s.id = p_submission_id and s.status <> 'evaluated'
  for update of s;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND_OR_ALREADY_EVALUATED' using errcode = 'P0002';
  end if;
  if jsonb_typeof(v_rubric) is distinct from 'array' then
    raise exception 'INVALID_RUBRIC' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rubric_scores) <> jsonb_array_length(v_rubric) then
    raise exception 'RUBRIC_SCORE_COUNT_MISMATCH' using errcode = '22023';
  end if;
  if jsonb_array_length(v_rubric) = 0 then
    raise exception 'MISSING_GRADING_RUBRIC' using errcode = '22023';
  end if;
  for v_index in 0..jsonb_array_length(v_rubric) - 1 loop
    if jsonb_typeof(v_rubric -> v_index) is distinct from 'object'
      or jsonb_typeof(p_rubric_scores -> v_index) is distinct from 'object'
      or nullif(btrim(v_rubric -> v_index ->> 'criterion'), '') is null
      or coalesce(v_rubric -> v_index ->> 'points', '') !~ '^[0-9]+$'
      or coalesce(p_rubric_scores -> v_index ->> 'points', '') !~ '^[0-9]+$' then
      raise exception 'INVALID_RUBRIC_OR_SCORE' using errcode = '22023';
    end if;
    v_criterion_max := (v_rubric -> v_index ->> 'points')::numeric;
    v_criterion_score := (p_rubric_scores -> v_index ->> 'points')::numeric;
    if v_criterion_max > v_max_points
      or v_criterion_score < 0
      or v_criterion_score > v_criterion_max then
      raise exception 'SCORE_EXCEEDS_CRITERION' using errcode = '22023';
    end if;
    v_rubric_total := v_rubric_total + v_criterion_max::bigint;
    v_score := v_score + v_criterion_score::integer;
  end loop;
  if v_rubric_total <> v_max_points or v_score > v_max_points then
    raise exception 'SCORE_EXCEEDS_MAXIMUM' using errcode = '22023';
  end if;

  update public.contest_submissions
  set status = 'evaluated',
      is_correct = (v_score = v_max_points),
      points = v_score::integer,
      rubric_scores = p_rubric_scores,
      evaluator_comment = nullif(trim(coalesce(p_evaluator_comment, '')), ''),
      evaluated_by = auth.uid(),
      evaluated_at = now()
  where id = p_submission_id;

  update public.contest_attempts
  set score = greatest(0, score - v_old_points + v_score::integer)
  where id = v_attempt_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images, status, is_correct, points, rubric_scores
  )
  select s.id, s.attempt_id, s.question_id, s.answer, s.solution_images, s.status, s.is_correct, s.points, s.rubric_scores
  from public.contest_submissions s
  where s.id = p_submission_id;

  return jsonb_build_object('status', 'evaluated', 'points', v_score);
end;
$function$;

revoke all on function public.grade_contest_solution(uuid, jsonb, text) from public, anon;
grant execute on function public.grade_contest_solution(uuid, jsonb, text) to authenticated;

notify pgrst, 'reload schema';
