alter table public.contest_submission_history
  add column if not exists request_id text,
  add column if not exists is_practice boolean not null default false;

create or replace function public.contest_award_dynamic_cp(
  p_contest_id uuid,
  p_question_id uuid,
  p_solver_id uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $function$
  with writer_first_submissions as (
    select
      attempt.contest_id,
      events.question_id,
      attempt.user_id,
      min(events.submitted_at) as first_submitted_at
    from (
      select
        history.attempt_id,
        history.question_id,
        history.submitted_at
      from public.contest_submission_history as history
      join public.contest_attempts as attempt
        on attempt.id = history.attempt_id
      where history.status = 'evaluated'
        and not history.is_practice
        and attempt.contest_id = p_contest_id
        and history.question_id = p_question_id

      union all

      select
        submission.attempt_id,
        submission.question_id,
        submission.submitted_at
      from public.contest_submissions as submission
      join public.contest_attempts as attempt
        on attempt.id = submission.attempt_id
      where submission.status = 'evaluated'
        and not submission.is_practice
        and attempt.contest_id = p_contest_id
        and submission.question_id = p_question_id
    ) as events
    join public.contest_attempts as attempt
      on attempt.id = events.attempt_id
    group by attempt.contest_id, events.question_id, attempt.user_id
  )
  select public.participant_dynamic_contest_points(
    question.points,
    (
      select count(*)::integer
      from writer_first_submissions as prior_writer
      where prior_writer.contest_id = p_contest_id
        and prior_writer.question_id = p_question_id
        and prior_writer.user_id <> p_solver_id
        and prior_writer.first_submitted_at < coalesce((
          select current_writer.first_submitted_at
          from writer_first_submissions as current_writer
          where current_writer.contest_id = p_contest_id
            and current_writer.question_id = p_question_id
            and current_writer.user_id = p_solver_id
        ), now())
    ),
    (
      select count(distinct attempt.user_id)::integer
      from public.contest_attempts as attempt
      where attempt.contest_id = p_contest_id
    )
  )
  from public.contest_questions as question
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id;
$function$;

revoke all on function public.contest_award_dynamic_cp(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.contest_award_dynamic_cp(uuid, uuid, uuid)
  to service_role;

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
        when exists (
          select 1
          from public.contest_submissions as submission
          where submission.attempt_id = p_attempt_id
            and submission.question_id = question.question_id
            and submission.status = 'evaluated'
            and submission.is_correct
            and not submission.is_practice
        ) then least(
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
        )
        else -100 * coalesce((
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

do $patch_submit_contest_answer$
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
  if position(
    'v_dynamic_cp := public.contest_award_dynamic_cp(p_contest_id, p_question_id, v_user_id);'
    in v_definition
  ) > 0 then
    v_updated_definition := v_definition;
  elsif position(
    'v_dynamic_cp := public.calculate_dynamic_cp(p_contest_id, p_question_id);'
    in v_definition
  ) > 0 then
    v_updated_definition := replace(
      v_definition,
      'v_dynamic_cp := public.calculate_dynamic_cp(p_contest_id, p_question_id);',
      'v_dynamic_cp := public.contest_award_dynamic_cp(p_contest_id, p_question_id, v_user_id);'
    );
  else
    raise exception 'CONTEST_CP_AWARD_ASSIGNMENT_NOT_FOUND';
  end if;

  v_updated_definition := replace(
    v_updated_definition,
    '-- Update attempt score for non-practice correct answers',
    '-- Recompute attempt score after every official submission'
  );
  v_updated_definition := regexp_replace(
    v_updated_definition,
    $pattern$  if v_is_correct and not v_is_practice then[[:space:]]+update public\.contest_attempts[[:space:]]+set score = greatest\(0, score \+ v_points_awarded\)[[:space:]]+where id = v_attempt_id;[[:space:]]+end if;$pattern$,
    $replacement$  if not v_is_practice then
    update public.contest_attempts
    set score = public.contest_attempt_total_points(v_attempt_id)
    where id = v_attempt_id;
  end if;$replacement$,
    'g'
  );

  if v_updated_definition !~ 'v_dynamic_cp := public\.contest_award_dynamic_cp\(p_contest_id, p_question_id, v_user_id\);'
    or position(
      'set dynamic_cp = public.calculate_dynamic_cp(p_contest_id, p_question_id)'
      in v_updated_definition
    ) = 0 then
    raise exception 'CONTEST_CP_AWARD_MUST_USE_PRIOR_OTHER_WRITERS';
  end if;
  if position(
    'set score = public.contest_attempt_total_points(v_attempt_id)'
    in v_updated_definition
  ) = 0 then
    raise exception 'CONTEST_ATTEMPT_SCORE_MUST_INCLUDE_WRONG_ATTEMPTS';
  end if;

  if v_updated_definition <> v_definition then
    execute v_updated_definition;
  end if;
end;
$patch_submit_contest_answer$;

with writer_first_submissions as (
  select
    attempt.contest_id,
    events.question_id,
    attempt.user_id,
    min(events.submitted_at) as first_submitted_at
  from (
    select
      history.attempt_id,
      history.question_id,
      history.submitted_at
    from public.contest_submission_history as history
    where history.status = 'evaluated'
      and not history.is_practice

    union all

    select
      submission.attempt_id,
      submission.question_id,
      submission.submitted_at
    from public.contest_submissions as submission
    where submission.status = 'evaluated'
      and not submission.is_practice
  ) as events
  join public.contest_attempts as attempt
    on attempt.id = events.attempt_id
  group by attempt.contest_id, events.question_id, attempt.user_id
),
scoring_inputs as (
  select
    submission.id,
    submission.attempt_id,
    submission.question_id,
    submission.is_correct,
    attempt.user_id,
    question.points as initial_points,
    count(distinct writer.user_id)::integer as prior_writers,
    (
      select count(distinct participant.user_id)::integer
      from public.contest_attempts as participant
      where participant.contest_id = attempt.contest_id
    ) as participant_count,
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
  left join writer_first_submissions as writer
    on writer.contest_id = attempt.contest_id
   and writer.question_id = submission.question_id
   and writer.user_id <> attempt.user_id
   and writer.first_submitted_at < coalesce((
     select current_writer.first_submitted_at
     from writer_first_submissions as current_writer
     where current_writer.contest_id = attempt.contest_id
       and current_writer.question_id = submission.question_id
       and current_writer.user_id = attempt.user_id
   ), submission.submitted_at)
  left join public.contest_submission_history as history
    on history.attempt_id = submission.attempt_id
   and history.question_id = submission.question_id
   and history.status = 'evaluated'
   and not history.is_correct
   and not history.is_practice
   and history.submitted_at < submission.submitted_at
  where contest.finalized_at is null
    and question.submission_type <> 'solution_required'
    and submission.status = 'evaluated'
    and not submission.is_practice
  group by
    submission.id,
    submission.attempt_id,
    submission.question_id,
    submission.is_correct,
    attempt.user_id,
    attempt.contest_id,
    question.points,
    submission.submitted_at
),
recalculated_submissions as (
  select
    inputs.id,
    inputs.eligible_wrong_attempts,
    public.contest_point_score(
      public.participant_dynamic_contest_points(
        inputs.initial_points,
        inputs.prior_writers,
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
set score = public.contest_attempt_total_points(attempt.id)
from public.contests as contest
where contest.id = attempt.contest_id
  and contest.finalized_at is null;

do $prior_writer_scoring_assertions$
declare
  v_submit_definition text := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_award_definition text := pg_get_functiondef(
    'public.contest_award_dynamic_cp(uuid,uuid,uuid)'::regprocedure
  );
  v_dynamic_definition text := pg_get_functiondef(
    'public.calculate_dynamic_cp(uuid,uuid)'::regprocedure
  );
  v_progress_definition text := pg_get_functiondef(
    'public.get_contest_question_progress_stats(uuid)'::regprocedure
  );
  v_attempt_points_definition text := pg_get_functiondef(
    'public.contest_attempt_total_points(uuid)'::regprocedure
  );
begin
  if public.participant_dynamic_contest_points(200, 0, 2) <> 200
    or public.participant_dynamic_contest_points(200, 1, 2) <> 183
    or public.participant_dynamic_contest_points(200, 2, 2) <> 167 then
    raise exception 'PARTICIPANT_CP_WRITER_FORMULA_ASSERTION_FAILED';
  end if;
  if position('prior_writer.user_id <> p_solver_id' in v_award_definition) = 0
    or position('prior_writer.first_submitted_at < coalesce' in v_award_definition) = 0
    or position('contest_award_dynamic_cp(p_contest_id, p_question_id, v_user_id)' in v_submit_definition) = 0
    or position(
      'set score = public.contest_attempt_total_points(v_attempt_id)'
      in v_submit_definition
    ) = 0 then
    raise exception 'CONTEST_CP_AWARD_COUNTS_CURRENT_SOLVER';
  end if;
  if v_dynamic_definition ~ 'submission\.is_correct[[:space:]]*=[[:space:]]*true'
    or position('written_count' in v_progress_definition) = 0 then
    raise exception 'CONTEST_CP_WRITER_PROGRESS_NOT_INSTALLED';
  end if;
  if public.contest_point_score(200, 0::numeric, 120, 1, true) <> 100
    or public.contest_point_score(200, 0::numeric, 120, 0, false) <> 0 then
    raise exception 'CONTEST_WRONG_ANSWER_PENALTY_ASSERTION_FAILED';
  end if;
  if position('not history.is_correct' in v_attempt_points_definition) = 0
    or position('else -100 * coalesce' in v_attempt_points_definition) = 0 then
    raise exception 'CONTEST_SCORE_MUST_NOT_DOUBLE_DEDUCT_AFTER_CORRECT';
  end if;
end;
$prior_writer_scoring_assertions$;

notify pgrst, 'reload schema';