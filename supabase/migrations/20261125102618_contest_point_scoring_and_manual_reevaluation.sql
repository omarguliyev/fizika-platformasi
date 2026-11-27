-- Use fixed point values for automatic contest questions and keep each
-- submission independently addressable for grading and audit.
alter table public.contest_submissions
  drop constraint if exists contest_submissions_attempt_id_question_id_key;

create unique index if not exists idx_contest_submissions_attempt_question_request
  on public.contest_submissions(attempt_id, question_id, request_id)
  where request_id is not null and is_practice = false;

alter table public.contest_submission_history
  add column if not exists request_id text,
  add column if not exists evaluator_comment text,
  add column if not exists evaluated_by uuid references auth.users(id),
  add column if not exists evaluated_at timestamptz,
  add column if not exists wrong_attempts integer not null default 0
    check (wrong_attempts >= 0),
  add column if not exists time_taken_seconds integer
    check (time_taken_seconds is null or time_taken_seconds >= 0),
  add column if not exists is_practice boolean not null default false,
  add column if not exists original_submitted_at timestamptz;

create or replace function public.contest_point_score(
  p_initial_points integer,
  p_elapsed_minutes numeric,
  p_wrong_attempts integer,
  p_is_solved boolean
)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case
    when not coalesce(p_is_solved, false) or coalesce(p_initial_points, 0) <= 0 then 0
    else greatest(
      ceil(p_initial_points::numeric * 0.3)::integer,
      least(
        p_initial_points,
        floor(
          p_initial_points::numeric
          - (p_initial_points::numeric / 250.0)
            * greatest(coalesce(p_elapsed_minutes, 0), 0)
          - 50 * greatest(coalesce(p_wrong_attempts, 0), 0)
        )::integer
      )
    )
  end;
$function$;

revoke all on function public.contest_point_score(integer, numeric, integer, boolean)
  from public, anon;
grant execute on function public.contest_point_score(integer, numeric, integer, boolean)
  to authenticated, service_role;

create or replace function public.contest_attempt_total_points(p_attempt_id uuid)
returns integer
language sql
stable
set search_path = ''
as $function$
  select coalesce(sum(question_score.points), 0)::integer
  from (
    select
      question.question_id,
      case
        when question.submission_type = 'solution_required' then coalesce((
          select submission.points
          from public.contest_submissions as submission
          where submission.attempt_id = p_attempt_id
            and submission.question_id = question.question_id
            and submission.status = 'evaluated'
            and not submission.is_practice
          order by submission.submitted_at desc, submission.id desc
          limit 1
        ), 0)
        else coalesce((
          select max(submission.points)
          from public.contest_submissions as submission
          where submission.attempt_id = p_attempt_id
            and submission.question_id = question.question_id
            and submission.status = 'evaluated'
            and submission.is_correct
            and not submission.is_practice
        ), 0)
      end as points
    from public.contest_attempts as attempt
    join public.contest_questions as question
      on question.contest_id = attempt.contest_id
    where attempt.id = p_attempt_id
  ) as question_score;
$function$;

revoke all on function public.contest_attempt_total_points(uuid)
  from public, anon, authenticated;
grant execute on function public.contest_attempt_total_points(uuid)
  to service_role;

create or replace function public.capture_contest_submission_history_details()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  select
    coalesce(new.request_id, submission.request_id),
    coalesce(new.evaluator_comment, submission.evaluator_comment),
    coalesce(new.evaluated_by, submission.evaluated_by),
    coalesce(new.evaluated_at, submission.evaluated_at),
    submission.wrong_attempts,
    submission.time_taken_seconds,
    submission.is_practice,
    submission.submitted_at
  into
    new.request_id,
    new.evaluator_comment,
    new.evaluated_by,
    new.evaluated_at,
    new.wrong_attempts,
    new.time_taken_seconds,
    new.is_practice,
    new.original_submitted_at
  from public.contest_submissions as submission
  where submission.id = new.submission_id;

  return new;
end;
$function$;

drop trigger if exists contest_submission_history_capture_details
  on public.contest_submission_history;
create trigger contest_submission_history_capture_details
  before insert on public.contest_submission_history
  for each row execute function public.capture_contest_submission_history_details();
revoke all on function public.capture_contest_submission_history_details()
  from public, anon, authenticated;

alter table public.contest_reward_settings
  add column if not exists wrong_answer_penalty integer not null default 50
    check (wrong_answer_penalty between 0 and 1000);

alter table public.contest_reward_settings
  alter column wrong_answer_penalty set default 50;
update public.contest_reward_settings
set wrong_answer_penalty = 50
where id = true;

-- Replace the dynamic solver-tier calculation with the configured initial
-- problem points and the fixed Codeforces-style decay/penalty formula.
do $automatic_scoring$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );

  v_old := $source$
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
$source$;
  v_new := $source$
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  if p_request_id is null or p_request_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'INVALID_SUBMISSION_REQUEST_ID' using errcode = '22023';
  end if;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic request validation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select count(*)::integer into v_wrong_attempts
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.is_correct = false
    and submission.is_practice = false;
$source$;
  v_new := $source$
  select count(*)::integer into v_wrong_attempts
  from public.contest_submission_history as history
  where history.attempt_id = v_attempt_id
    and history.question_id = p_question_id
    and history.status = 'evaluated'
    and history.is_correct = false
    and history.is_practice = false;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic wrong-attempt counting';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select coalesce(settings.wrong_answer_penalty, 100)
  into v_penalty
  from public.contest_reward_settings as settings
  where settings.id = true;
  v_penalty := coalesce(v_penalty, 100);
$source$;
  v_new := $source$
  v_penalty := 50;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic wrong-answer penalty setting';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  -- Compute dynamic CP based on current solver %
  v_dynamic_cp := public.calculate_dynamic_cp(p_contest_id, p_question_id);
$source$;
  v_new := $source$
  -- The configured contest-question points are the initial problem value.
  v_dynamic_cp := v_question_points;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate dynamic problem value calculation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  if v_is_practice then
    -- Practice submissions: use final frozen CP, no time reduction effect
    v_time_adjusted_score := v_dynamic_cp;
  else
    v_time_adjusted_score := greatest(
      ceiling(0.3 * v_dynamic_cp)::integer,
      v_dynamic_cp - floor((120 * v_dynamic_cp * v_time_elapsed_seconds)::numeric / (250 * v_duration_seconds))::integer
    );
  end if;
$source$;
  v_new := $source$
  if v_is_practice then
    v_time_adjusted_score := v_question_points;
  else
    v_time_adjusted_score := public.contest_point_score(
      v_question_points,
      v_time_elapsed_seconds::numeric / 60.0,
      0,
      true
    );
  end if;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic time-decay calculation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  -- Wrong-answer penalty: subtract penalty per wrong attempt, floor at 0
  if v_is_correct then
    v_points_awarded := greatest(0, v_time_adjusted_score - v_wrong_attempts * v_penalty);
  else
    v_points_awarded := 0;
  end if;
$source$;
  v_new := $source$
  v_points_awarded := public.contest_point_score(
    v_question_points,
    v_time_elapsed_seconds::numeric / 60.0,
    v_wrong_attempts,
    v_is_correct
  );
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic awarded-points calculation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
    insert into public.contest_submissions (
      attempt_id, question_id, answer, is_correct, points, xp_awarded,
      status, wrong_attempts, time_taken_seconds, is_practice, request_id, submitted_at
    )
    values (
      v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
      v_points_awarded, 0, 'evaluated', v_wrong_attempts,
      case when v_is_correct then v_time_elapsed_seconds else null end,
      v_is_practice, p_request_id, now()
    )
    on conflict (attempt_id, question_id) do update
      set answer = excluded.answer,
          is_correct = excluded.is_correct,
          points = excluded.points,
          xp_awarded = excluded.xp_awarded,
          status = 'evaluated',
          wrong_attempts = excluded.wrong_attempts,
          time_taken_seconds = excluded.time_taken_seconds,
          is_practice = excluded.is_practice,
          request_id = excluded.request_id,
          solution_images = '[]'::jsonb,
          evaluator_comment = null,
          evaluated_by = null,
          evaluated_at = null,
          submitted_at = now()
    returning id into v_submission_id;
$source$;
  v_new := $source$
    insert into public.contest_submissions (
      attempt_id, question_id, answer, is_correct, points, xp_awarded,
      status, wrong_attempts, time_taken_seconds, is_practice, request_id, submitted_at
    )
    values (
      v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
      v_points_awarded, 0, 'evaluated', v_wrong_attempts,
      case when v_is_correct then v_time_elapsed_seconds else null end,
      v_is_practice, p_request_id, now()
    )
    returning id into v_submission_id;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic submission upsert';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points
  )
  select submission.id, submission.attempt_id, submission.question_id,
         submission.answer, submission.status, submission.is_correct, submission.points
  from public.contest_submissions as submission
  where submission.id = v_submission_id;
$source$;
  v_new := $source$
  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points,
    request_id, wrong_attempts, time_taken_seconds, is_practice,
    original_submitted_at
  )
  select submission.id, submission.attempt_id, submission.question_id,
         submission.answer, submission.status, submission.is_correct, submission.points,
         submission.request_id, submission.wrong_attempts,
         submission.time_taken_seconds, submission.is_practice,
         submission.submitted_at
  from public.contest_submissions as submission
  where submission.id = v_submission_id;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic submission history insert';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  update public.contest_questions
  set dynamic_cp = public.calculate_dynamic_cp(p_contest_id, p_question_id)
  where contest_id = p_contest_id and question_id = p_question_id;
$source$;
  v_new := $source$
  update public.contest_questions
  set dynamic_cp = v_question_points
  where contest_id = p_contest_id and question_id = p_question_id;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate dynamic problem value update';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end;
$automatic_scoring$;

-- A manual evaluation is the final score for the newest reviewed written
-- attempt. Re-grading the same submission replaces its score, while both the
-- prior evaluation and the new evaluation remain in the audit history.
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
  v_attempt_id uuid;
  v_question_id uuid;
  v_submission_status text;
  v_submission_type text;
  v_max_points integer;
  v_rubric jsonb;
  v_score bigint := 0;
  v_index integer;
  v_criterion_max numeric;
  v_criterion_score numeric;
  v_rubric_total bigint := 0;
  v_contest_finalized_at timestamptz;
  v_total_points integer;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rubric_scores) is distinct from 'array' then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;
  if p_evaluator_comment is not null and length(p_evaluator_comment) > 5000 then
    raise exception 'COMMENT_TOO_LONG' using errcode = '22023';
  end if;

  select submission.attempt_id
  into v_attempt_id
  from public.contest_submissions as submission
  where submission.id = p_submission_id;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform 1
  from public.contests as contest
  join public.contest_attempts as attempt
    on attempt.contest_id = contest.id
  where attempt.id = v_attempt_id
  for update of contest, attempt;

  select
    submission.question_id,
    submission.status,
    question.points,
    question.grading_rubric,
    contest.finalized_at,
    question.submission_type
  into
    v_question_id,
    v_submission_status,
    v_max_points,
    v_rubric,
    v_contest_finalized_at,
    v_submission_type
  from public.contest_submissions as submission
  join public.contest_attempts as attempt
    on attempt.id = submission.attempt_id
  join public.contests as contest
    on contest.id = attempt.contest_id
  join public.contest_questions as question
    on question.contest_id = contest.id
   and question.question_id = submission.question_id
  where submission.id = p_submission_id
  for update of submission;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_contest_finalized_at is not null then
    raise exception 'CONTEST_RESULTS_FINALIZED' using errcode = '55000';
  end if;
  if v_submission_type <> 'solution_required' then
    raise exception 'MANUAL_EVALUATION_REQUIRED' using errcode = '22023';
  end if;
  if v_submission_status not in ('submitted', 'under_review', 'evaluated', 'rejected') then
    raise exception 'SUBMISSION_NOT_REVIEWABLE' using errcode = '55000';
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

  if v_submission_status in ('evaluated', 'rejected') then
    insert into public.contest_submission_history (
      submission_id, attempt_id, question_id, answer, solution_images,
      status, is_correct, points, rubric_scores, evaluator_comment, evaluated_by,
      evaluated_at, original_submitted_at
    )
    select
      submission.id, submission.attempt_id, submission.question_id,
      submission.answer, submission.solution_images, submission.status,
      submission.is_correct, submission.points, submission.rubric_scores,
      submission.evaluator_comment, submission.evaluated_by,
      submission.evaluated_at, submission.submitted_at
    from public.contest_submissions as submission
    where submission.id = p_submission_id;
  end if;

  update public.contest_submissions
  set status = 'evaluated',
      is_correct = (v_score = v_max_points),
      points = v_score::integer,
      xp_awarded = 0,
      rubric_scores = p_rubric_scores,
      evaluator_comment = nullif(trim(coalesce(p_evaluator_comment, '')), ''),
      evaluated_by = auth.uid(),
      evaluated_at = now()
  where id = p_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images,
    status, is_correct, points, rubric_scores, evaluator_comment, evaluated_by,
    evaluated_at, original_submitted_at
  )
  select
    submission.id, submission.attempt_id, submission.question_id,
    submission.answer, submission.solution_images, submission.status,
    submission.is_correct, submission.points, submission.rubric_scores,
    submission.evaluator_comment, submission.evaluated_by,
    submission.evaluated_at, submission.submitted_at
  from public.contest_submissions as submission
  where submission.id = p_submission_id;

  update public.contest_attempts as attempt
  set score = public.contest_attempt_total_points(attempt.id)
  where attempt.id = v_attempt_id;

  select public.contest_attempt_total_points(v_attempt_id)
  into v_total_points;

  return jsonb_build_object(
    'status', 'evaluated',
    'points', v_score,
    'totalPoints', v_total_points
  );
end;
$function$;

revoke all on function public.grade_contest_solution(uuid, jsonb, text)
  from public, anon;
grant execute on function public.grade_contest_solution(uuid, jsonb, text)
  to authenticated;

-- Use the same canonical per-question score selection for contest finalization
-- as live manual grading, so submissions/re-grades cannot accumulate points.
do $final_score$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.finalize_contest_rewards(uuid,boolean)'::regprocedure
  );

  v_old := $source$
      coalesce(sum(submission.points) filter (where submission.is_practice = false), 0)::integer as final_points
    from public.contest_attempts as attempt
    join public.profiles as profile on profile.id = attempt.user_id
    left join public.contest_submissions as submission
      on submission.attempt_id = attempt.id
     and submission.status = 'evaluated'
    where attempt.contest_id = p_contest_id
    group by attempt.user_id, attempt.rating_division, profile.level
$source$;
  v_new := $source$
      public.contest_attempt_total_points(attempt.id) as final_points
    from public.contest_attempts as attempt
    join public.profiles as profile on profile.id = attempt.user_id
    where attempt.contest_id = p_contest_id
    group by attempt.id, attempt.user_id, attempt.rating_division, profile.level
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest final score aggregation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$final_score$;

notify pgrst, 'reload schema';