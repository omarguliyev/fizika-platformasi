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
  select greatest(
    ceil(greatest(coalesce(p_initial_points, 0), 0)::numeric * 0.75)::integer,
    least(
      greatest(coalesce(p_initial_points, 0), 0),
      round(
        greatest(coalesce(p_initial_points, 0), 0)::numeric
        * (1 - 0.25 * least(
          greatest(coalesce(p_successful_solvers, 0), 0),
          greatest(coalesce(p_participant_count, 0), 0)
        )::numeric / greatest(coalesce(p_participant_count, 0), 1))
      )::integer
    )
  )
$function$;

do $quarter_cp_backfill$
begin
  if to_regprocedure(
    'public.contest_point_score(integer,numeric,integer,integer,boolean)'
  ) is not null
    and exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'contests'
        and column_name = 'original_duration_minutes'
    ) then
    execute $backfill$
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
          ) as participant_count,
          coalesce(
            submission.time_taken_seconds::numeric / 60.0,
            greatest(
              0,
              extract(epoch from (
                submission.submitted_at - coalesce(contest.starts_at, attempt.started_at)
              )) / 60.0
            )
          ) as elapsed_minutes,
          coalesce(contest.original_duration_minutes, 120) as duration_minutes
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
            inputs.elapsed_minutes,
            inputs.duration_minutes,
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
    $backfill$;
    execute $attempt_totals$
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
    $attempt_totals$;
  elsif exists (
    select 1
    from public.contest_submissions as submission
    join public.contest_attempts as attempt
      on attempt.id = submission.attempt_id
    join public.contests as contest
      on contest.id = attempt.contest_id
    where contest.finalized_at is null
      and submission.status = 'evaluated'
      and not submission.is_practice
  ) then
    raise exception 'CONTEST_CP_BACKFILL_SCHEMA_NOT_READY';
  end if;
end;
$quarter_cp_backfill$;

do $quarter_cp_assertions$
begin
  if public.participant_dynamic_contest_points(100, 0, 2) <> 100
    or public.participant_dynamic_contest_points(100, 1, 2) <> 88
    or public.participant_dynamic_contest_points(100, 2, 2) <> 75
    or public.participant_dynamic_contest_points(100, 50, 100) <> 88
    or public.participant_dynamic_contest_points(100, 100, 100) <> 75 then
    raise exception 'PARTICIPANT_CP_QUARTER_DECREASE_ASSERTION_FAILED';
  end if;
end;
$quarter_cp_assertions$;

notify pgrst, 'reload schema';