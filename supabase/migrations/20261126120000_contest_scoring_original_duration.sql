alter table public.contests
  add column if not exists original_duration_minutes integer;

update public.contests
set original_duration_minutes = greatest(
  1,
  floor(extract(epoch from (ends_at - starts_at)) / 60.0)::integer
)
where original_duration_minutes is null
  and starts_at is not null
  and ends_at is not null
  and ends_at > starts_at;

do $duration_constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'contests_original_duration_minutes_positive'
      and conrelid = 'public.contests'::regclass
  ) then
    alter table public.contests
      add constraint contests_original_duration_minutes_positive
      check (original_duration_minutes is null or original_duration_minutes > 0);
  end if;
end;
$duration_constraint$;

create or replace function public.capture_original_contest_duration()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.original_duration_minutes is null
    and new.starts_at is not null
    and new.ends_at is not null
    and new.ends_at > new.starts_at then
    new.original_duration_minutes :=
      greatest(1, floor(extract(epoch from (new.ends_at - new.starts_at)) / 60.0)::integer);
  end if;
  return new;
end;
$function$;

drop trigger if exists contests_capture_original_duration on public.contests;
create trigger contests_capture_original_duration
  before insert or update of starts_at, ends_at
  on public.contests
  for each row execute function public.capture_original_contest_duration();

create or replace function public.contest_point_score(
  p_initial_points integer,
  p_elapsed_minutes numeric,
  p_contest_duration_minutes integer,
  p_wrong_attempts integer,
  p_is_solved boolean
)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case
    when coalesce(p_initial_points, 0) <= 0 then 0
    when coalesce(p_is_solved, false) then p_initial_points
    else 0
  end;
$function$;

revoke all on function public.contest_point_score(
  integer,
  numeric,
  integer,
  integer,
  boolean
) from public, anon;
grant execute on function public.contest_point_score(
  integer,
  numeric,
  integer,
  integer,
  boolean
) to authenticated, service_role;

create or replace function public.contest_attempt_total_points(p_attempt_id uuid)
returns integer
language sql
stable
set search_path = ''
as $function$
select greatest(0, coalesce(sum(question_score.points), 0))::integer
from (
  select
    case
      when question.submission_type = 'solution_required' then least(
        greatest(question.points, 0),
        greatest(coalesce((
          select submission.points
          from public.contest_submissions as submission
          where submission.attempt_id = p_attempt_id
            and submission.question_id = question.question_id
            and submission.status = 'evaluated'
            and not submission.is_practice
          order by submission.submitted_at desc, submission.id desc
          limit 1
        ), 0), 0)
      )
      else least(
        greatest(question.points, 0),
        greatest(coalesce((
          select max(submission.points)
          from public.contest_submissions as submission
          where submission.attempt_id = p_attempt_id
            and submission.question_id = question.question_id
            and submission.status = 'evaluated'
            and submission.is_correct
            and not submission.is_practice
        ), 0), 0)
      ) - 100 * coalesce((
        select count(distinct coalesce(history.request_id, history.id::text))::integer
        from public.contest_submission_history as history
        where history.attempt_id = p_attempt_id
          and history.question_id = question.question_id
          and history.status = 'evaluated'
          and not history.is_correct
          and not history.is_practice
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
  select public.contest_point_score(
    p_initial_points,
    p_elapsed_minutes,
    120,
    p_wrong_attempts,
    p_is_solved
  );
$function$;

revoke all on function public.contest_point_score(integer, numeric, integer, boolean)
  from public, anon;
grant execute on function public.contest_point_score(integer, numeric, integer, boolean)
  to authenticated, service_role;

alter table public.contest_reward_settings
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);
alter table public.contest_reward_settings
  alter column wrong_answer_penalty set default 100;
update public.contest_reward_settings
set wrong_answer_penalty = 100
where wrong_answer_penalty is distinct from 100;

alter table public.contest_reward_snapshots
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);
alter table public.contest_reward_snapshots
  alter column wrong_answer_penalty set default 100;
update public.contest_reward_snapshots
set wrong_answer_penalty = 100
where wrong_answer_penalty is distinct from 100;

do $submit_scoring_patch$
declare
  v_definition text;
  v_duration_expression text;
begin
  if to_regprocedure('public.submit_contest_answer(uuid,uuid,text,text)') is null then
    raise exception 'CONTEST_SUBMISSION_RPC_NOT_FOUND';
  end if;

  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_definition := regexp_replace(
    v_definition,
    'v_dynamic_cp := public\.calculate_dynamic_cp\([^;]*\);',
    'v_dynamic_cp := v_question_points;',
    'g'
  );
  if position('calculate_dynamic_cp' in v_definition) > 0 then
    raise exception 'AUTOMATIC_CONTEST_SCORING_STILL_USES_DYNAMIC_CP';
  end if;

  v_duration_expression :=
    'coalesce(' ||
    '(select contest.original_duration_minutes ' ||
    'from public.contests as contest where contest.id = p_contest_id), 120)';

  v_definition := regexp_replace(
    v_definition,
    '(public\.contest_point_score\(\s*v_question_points,\s*v_time_elapsed_seconds::numeric\s*/\s*60\.0\s*,)\s*0\s*,\s*true',
    E'\\1' || v_duration_expression || ', 0, true',
    'g'
  );
  v_definition := regexp_replace(
    v_definition,
    '(public\.contest_point_score\(\s*v_question_points,\s*v_time_elapsed_seconds::numeric\s*/\s*60\.0\s*,)\s*v_wrong_attempts\s*,\s*v_is_correct',
    E'\\1' || v_duration_expression || ', v_wrong_attempts, v_is_correct',
    'g'
  );
  if position('contest.original_duration_minutes' in v_definition) = 0 then
    raise exception 'CONTEST_DURATION_NOT_WIRED_TO_SUBMISSION_SCORING';
  end if;
  execute v_definition;
end;
$submit_scoring_patch$;

with automatic_submission_attempts as (
  select
    submission.id,
    count(distinct coalesce(history.request_id, history.id::text))::integer
      as eligible_wrong_attempts
  from public.contest_submissions as submission
  join public.contest_attempts as attempt
    on attempt.id = submission.attempt_id
  join public.contests as contest
    on contest.id = attempt.contest_id
  join public.contest_questions as question
    on question.contest_id = contest.id
   and question.question_id = submission.question_id
  left join public.contest_submission_history as history
    on history.attempt_id = submission.attempt_id
   and history.question_id = submission.question_id
   and history.status = 'evaluated'
   and not history.is_correct
   and not history.is_practice
   and (
     coalesce(history.original_submitted_at, history.submitted_at)
       < submission.submitted_at
     or (
       coalesce(history.original_submitted_at, history.submitted_at)
         = submission.submitted_at
       and history.submission_id < submission.id
     )
   )
  where contest.finalized_at is null
    and question.submission_type <> 'solution_required'
    and submission.status = 'evaluated'
    and not submission.is_practice
  group by submission.id
),
recalculated_submissions as (
  select
    submission.id,
    attempts.eligible_wrong_attempts,
    public.contest_point_score(
      question.points,
      coalesce(
        submission.time_taken_seconds::numeric / 60.0,
        greatest(
          0,
          extract(epoch from (
            submission.submitted_at - coalesce(contest.starts_at, attempt.started_at)
          )) / 60.0
        )
      ),
      coalesce(contest.original_duration_minutes, 120),
      attempts.eligible_wrong_attempts,
      submission.is_correct
    ) as points
  from automatic_submission_attempts as attempts
  join public.contest_submissions as submission
    on submission.id = attempts.id
  join public.contest_attempts as attempt
    on attempt.id = submission.attempt_id
  join public.contests as contest
    on contest.id = attempt.contest_id
  join public.contest_questions as question
    on question.contest_id = contest.id
   and question.question_id = submission.question_id
)
update public.contest_submissions as submission
set points = recalculated.points,
    wrong_attempts = recalculated.eligible_wrong_attempts
from recalculated_submissions as recalculated
where submission.id = recalculated.id;

update public.contest_attempts as attempt
set score = public.contest_attempt_total_points(attempt.id)
from public.contests as contest
where contest.id = attempt.contest_id
  and contest.finalized_at is null;

do $final_rank_floor$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.finalize_contest_rewards(uuid,boolean)'::regprocedure
  );
  v_old := $source$
    rank() over (
      partition by participant.rating_division
      order by participant.final_points desc
    )::integer
$source$;
  v_new := $source$
    rank() over (
      partition by participant.rating_division
      order by greatest(0, participant.final_points) desc
    )::integer
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_new in v_definition) = 0 then
    if position(v_old in v_definition) = 0 then
      raise exception 'Could not locate final contest ranking expression';
    end if;
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  end if;
end;
$final_rank_floor$;

do $scoring_assertions$
begin
  if public.contest_point_score(1, 0, 120, 0, true) <> 1
    or public.contest_point_score(100, 100, 120, 0, true) <> 100
    or public.contest_point_score(100, 0, 120, 0, false) <> 0
    or public.contest_point_score(500, 0, 120, 0, true) <> 500
    or public.contest_point_score(500, 10, 120, 2, true) <> 500
    or public.contest_point_score(500, 1000, 120, 0, false) <> 0
    or position(
      'contest_submission_history' in pg_get_functiondef(
        'public.contest_attempt_total_points(uuid)'::regprocedure
      )
    ) = 0
    or position(
      'greatest(0, coalesce(sum(question_score.points), 0))' in pg_get_functiondef(
        'public.contest_attempt_total_points(uuid)'::regprocedure
      )
    ) = 0 then
    raise exception 'CONTEST_POINT_SCORING_ASSERTION_FAILED';
  end if;
end;
$scoring_assertions$;

notify pgrst, 'reload schema';
