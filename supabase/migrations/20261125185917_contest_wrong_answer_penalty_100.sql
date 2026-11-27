do $scoring_prerequisites$
declare
  v_submit_definition text;
begin
  if to_regprocedure('public.contest_point_score(integer,numeric,integer,boolean)') is null
    or to_regprocedure('public.contest_attempt_total_points(uuid)') is null
    or to_regprocedure('public.submit_contest_answer(uuid,uuid,text,text)') is null then
    raise exception 'CONTEST_POINT_SCORING_MIGRATION_REQUIRED';
  end if;

  v_submit_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  if position('contest_point_score' in v_submit_definition) = 0
    or position('calculate_dynamic_cp' in v_submit_definition) > 0 then
    raise exception 'AUTOMATIC_CONTEST_POINT_SCORING_NOT_INSTALLED';
  end if;
end;
$scoring_prerequisites$;

alter table public.contest_reward_settings
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);
alter table public.contest_reward_settings
  alter column wrong_answer_penalty set default 100;
update public.contest_reward_settings
set wrong_answer_penalty = 100
where id = true
  and wrong_answer_penalty is distinct from 100;

alter table public.contest_reward_snapshots
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);
alter table public.contest_reward_snapshots
  alter column wrong_answer_penalty set default 100;
update public.contest_reward_snapshots as snapshot
set wrong_answer_penalty = 100
from public.contests as contest
where contest.id = snapshot.contest_id
  and contest.finalized_at is null
  and snapshot.wrong_answer_penalty is distinct from 100;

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
          - 100 * greatest(coalesce(p_wrong_attempts, 0), 0)
        )::integer
      )
    )
  end;
$function$;

revoke all on function public.contest_point_score(integer, numeric, integer, boolean)
  from public, anon;
grant execute on function public.contest_point_score(integer, numeric, integer, boolean)
  to authenticated, service_role;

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
    wrong_attempts = recalculated.eligible_wrong_attempts,
    xp_awarded = 0
from recalculated_submissions as recalculated
where submission.id = recalculated.id;

update public.contest_attempts as attempt
set score = public.contest_attempt_total_points(attempt.id)
from public.contests as contest
where contest.id = attempt.contest_id
  and contest.finalized_at is null;

create or replace function public.recalculate_contest_automatic_scores(
  p_contest_id uuid
)
returns void
language plpgsql
set search_path = ''
as $function$
begin
  if not exists (
    select 1
    from public.contests as contest
    where contest.id = p_contest_id
      and contest.finalized_at is null
  ) then
    raise exception 'CONTEST_NOT_REOPENED_FOR_SCORE_CORRECTION'
      using errcode = '55000';
  end if;

  create temporary table if not exists contest_automatic_score_recalculation (
    submission_id uuid primary key,
    wrong_attempts integer not null,
    points integer not null
  ) on commit drop;
  truncate table pg_temp.contest_automatic_score_recalculation;

  insert into pg_temp.contest_automatic_score_recalculation (
    submission_id,
    wrong_attempts,
    points
  )
  with automatic_submission_attempts as (
    select
      submission.id,
      count(distinct coalesce(history.request_id, history.id::text))::integer
        as eligible_wrong_attempts
    from public.contest_submissions as submission
    join public.contest_attempts as attempt
      on attempt.id = submission.attempt_id
    join public.contest_questions as question
      on question.contest_id = attempt.contest_id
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
    where attempt.contest_id = p_contest_id
      and question.submission_type <> 'solution_required'
      and submission.status = 'evaluated'
      and not submission.is_practice
    group by submission.id
  )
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
      attempts.eligible_wrong_attempts,
      submission.is_correct
    )
  from automatic_submission_attempts as attempts
  join public.contest_submissions as submission
    on submission.id = attempts.id
  join public.contest_attempts as attempt
    on attempt.id = submission.attempt_id
  join public.contests as contest
    on contest.id = attempt.contest_id
  join public.contest_questions as question
    on question.contest_id = contest.id
   and question.question_id = submission.question_id;

  insert into public.contest_submission_history (
    submission_id,
    attempt_id,
    question_id,
    answer,
    status,
    is_correct,
    points
  )
  select
    submission.id,
    submission.attempt_id,
    submission.question_id,
    submission.answer,
    submission.status,
    submission.is_correct,
    submission.points
  from public.contest_submissions as submission
  join pg_temp.contest_automatic_score_recalculation as recalculated
    on recalculated.submission_id = submission.id
  where submission.points is distinct from recalculated.points
     or submission.wrong_attempts is distinct from recalculated.wrong_attempts;

  update public.contest_submissions as submission
  set points = recalculated.points,
      wrong_attempts = recalculated.wrong_attempts,
      xp_awarded = 0
  from pg_temp.contest_automatic_score_recalculation as recalculated
  where submission.id = recalculated.submission_id;

  update public.contest_attempts as attempt
  set score = public.contest_attempt_total_points(attempt.id)
  where attempt.contest_id = p_contest_id;
end;
$function$;

revoke all on function public.recalculate_contest_automatic_scores(uuid)
  from public, anon, authenticated;

do $reopen_scoring_correction$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  if to_regprocedure('public.reopen_contest_rewards_with_audit(uuid)') is null then
    raise exception 'CONTEST_REOPEN_AUDIT_FUNCTION_REQUIRED';
  end if;

  v_definition := pg_get_functiondef(
    'public.reopen_contest_rewards_with_audit(uuid)'::regprocedure
  );
  v_old := $source$
    v_result := public.reopen_contest_rewards_for_correction(p_contest_id);
    update public.contests
$source$;
  v_new := $source$
    v_result := public.reopen_contest_rewards_for_correction(p_contest_id);
    perform public.recalculate_contest_automatic_scores(p_contest_id);
    update public.contests
$source$;

  if position(v_new in v_definition) = 0 then
    if position(v_old in v_definition) = 0 then
      raise exception 'Could not locate audited contest-reopen scoring step';
    end if;
    v_definition := replace(v_definition, v_old, v_new);
    execute v_definition;
  end if;
end;
$reopen_scoring_correction$;

do $scoring_assertions$
begin
  if public.contest_point_score(100, 0, 0, true) <> 100
    or public.contest_point_score(500, 10, 1, true) <> 380
    or public.contest_point_score(500, 20, 2, true) <> 260
    or public.contest_point_score(500, 100, 0, true) <> 300
    or public.contest_point_score(500, 1000, 20, true) <> 150
    or public.contest_point_score(100, 0, 1, true) <> 30
    or public.contest_point_score(100, 0, 0, false) <> 0 then
    raise exception 'CONTEST_POINT_SCORING_ASSERTION_FAILED';
  end if;
end;
$scoring_assertions$;

notify pgrst, 'reload schema';