create or replace function public.participant_dynamic_contest_points(
  p_initial_points integer,
  p_successful_solvers integer,
  p_participant_count integer
)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select least(
    greatest(coalesce(p_initial_points, 0), 0),
    greatest(
      0,
      round(
        greatest(coalesce(p_initial_points, 0), 0)::numeric
        * (
          1 - least(
            greatest(coalesce(p_successful_solvers, 0), 0),
            greatest(coalesce(p_participant_count, 0), 0)
          )::numeric / (6 * greatest(coalesce(p_participant_count, 0), 1))
        )
      )::integer
    )
  )
$function$;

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
    when coalesce(p_initial_points, 0) <= 0 or not coalesce(p_is_solved, false) then 0
    else greatest(
      0,
      p_initial_points - 100 * greatest(coalesce(p_wrong_attempts, 0), 0)
    )
  end;
$function$;

revoke all on function public.contest_point_score(
  integer, numeric, integer, integer, boolean
) from public, anon;
grant execute on function public.contest_point_score(
  integer, numeric, integer, integer, boolean
) to authenticated, service_role;

do $no_time_decay_rpc$
declare
  v_definition text;
  v_updated_definition text;
begin
  if to_regprocedure('public.submit_contest_answer(uuid,uuid,text,text)') is null then
    raise exception 'CONTEST_SUBMISSION_RPC_NOT_FOUND';
  end if;

  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_updated_definition := regexp_replace(
    v_definition,
    'v_time_adjusted_score[[:space:]]*:=[[:space:]]*greatest\([^;]*\);',
    'v_time_adjusted_score := v_dynamic_cp;',
    'g'
  );
  v_updated_definition := regexp_replace(
    v_updated_definition,
    'v_time_adjusted_score[[:space:]]*:=[[:space:]]*case[^;]*;',
    'v_time_adjusted_score := v_dynamic_cp;',
    'g'
  );

  if v_updated_definition ~ 'v_time_adjusted_score[[:space:]]*:=[[:space:]]*(greatest|case)' then
    raise exception 'CONTEST_TIME_DECAY_NOT_REMOVED';
  end if;
  if v_updated_definition <> v_definition then
    execute v_updated_definition;
  end if;
end;
$no_time_decay_rpc$;

with automatic_submission_attempts as (
  select
    submission.id,
    count(distinct case
      when not coalesce(history_submission.is_practice, false)
        then history.id
    end)::integer as eligible_wrong_attempts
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
   and (
     history.submitted_at < submission.submitted_at
     or (
       history.submitted_at = submission.submitted_at
       and history.submission_id < submission.id
     )
   )
  left join public.contest_submissions as history_submission
    on history_submission.id = history.submission_id
  where contest.finalized_at is null
    and question.submission_type <> 'solution_required'
    and submission.status = 'evaluated'
    and not submission.is_practice
  group by submission.id
),
scoring_inputs as (
  select
    submission.id,
    attempts.eligible_wrong_attempts,
    submission.is_correct,
    question.points as initial_points,
    (
      select count(distinct previous_attempt.user_id)::integer
      from public.contest_submissions as previous_submission
      join public.contest_attempts as previous_attempt
        on previous_attempt.id = previous_submission.attempt_id
      where previous_attempt.contest_id = attempt.contest_id
        and previous_submission.question_id = submission.question_id
        and previous_submission.status = 'evaluated'
        and previous_submission.is_correct
        and not previous_submission.is_practice
        and (
          previous_submission.submitted_at < submission.submitted_at
          or (
            previous_submission.submitted_at = submission.submitted_at
            and previous_submission.id < submission.id
          )
        )
    ) as successful_solvers,
    (
      select count(distinct participant_attempt.user_id)::integer
      from public.contest_attempts as participant_attempt
      where participant_attempt.contest_id = attempt.contest_id
        and participant_attempt.created_at <= submission.submitted_at
    ) as participant_count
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
),
recalculated_submissions as (
  select
    inputs.id,
    inputs.eligible_wrong_attempts,
    public.contest_point_score(
      public.participant_dynamic_contest_points(
        inputs.initial_points,
        inputs.successful_solvers,
        inputs.participant_count
      ),
      0::numeric,
      120,
      inputs.eligible_wrong_attempts,
      inputs.is_correct
    ) as points
  from scoring_inputs as inputs
)
update public.contest_submissions as submission
set points = recalculated.points,
    wrong_attempts = recalculated.eligible_wrong_attempts
from recalculated_submissions as recalculated
where submission.id = recalculated.id;

update public.contest_attempts as attempt
set score = greatest(0, coalesce((
  select sum(submission.points)
  from public.contest_submissions as submission
  where submission.attempt_id = attempt.id
    and submission.status = 'evaluated'
    and submission.is_correct
    and not submission.is_practice
), 0))::integer
from public.contests as contest
where contest.id = attempt.contest_id
  and contest.finalized_at is null;

do $sixth_cp_assertions$
declare
  v_rpc_definition text := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
begin
  if public.participant_dynamic_contest_points(100, 0, 2) <> 100
    or public.participant_dynamic_contest_points(100, 1, 2) <> 92
    or public.participant_dynamic_contest_points(100, 2, 2) <> 83
    or public.participant_dynamic_contest_points(100, 1, 5) <> 97
    or public.participant_dynamic_contest_points(500, 100, 100) <> 417 then
    raise exception 'PARTICIPANT_CP_SIXTH_DECREASE_ASSERTION_FAILED';
  end if;
  if public.contest_point_score(100, 10000::numeric, 120, 0, true) <> 100
    or public.contest_point_score(100, 0::numeric, 120, 1, true) <> 0
    or public.contest_point_score(100, 0::numeric, 120, 0, false) <> 0 then
    raise exception 'CONTEST_NO_TIME_DECAY_ASSERTION_FAILED';
  end if;
  if v_rpc_definition ~ 'v_time_adjusted_score[[:space:]]*:=[[:space:]]*(greatest|case)' then
    raise exception 'CONTEST_RPC_TIME_DECAY_ASSERTION_FAILED';
  end if;
end;
$sixth_cp_assertions$;

notify pgrst, 'reload schema';