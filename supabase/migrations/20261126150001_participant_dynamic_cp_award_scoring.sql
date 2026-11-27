do $dynamic_cp_award$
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
  v_updated_definition := replace(
    v_definition,
    'v_dynamic_cp := v_question_points;',
    'v_dynamic_cp := public.calculate_dynamic_cp(p_contest_id, p_question_id);'
  );
  v_updated_definition := regexp_replace(
    v_updated_definition,
    '(public\.contest_point_score\(\s*)v_question_points(\s*,)',
    E'\\1v_dynamic_cp\\2',
    'g'
  );

  if v_updated_definition !~ 'v_dynamic_cp := public\.calculate_dynamic_cp\(p_contest_id, p_question_id\);'
    or v_updated_definition ~ 'public\.contest_point_score\(\s*v_question_points\s*,'
    or (
      v_updated_definition !~ 'public\.contest_point_score\(\s*v_dynamic_cp\s*,'
      and v_updated_definition !~ 'v_time_adjusted_score\s*:=\s*v_dynamic_cp'
    ) then
    raise exception 'DYNAMIC_CP_NOT_WIRED_TO_SUBMISSION_SCORING';
  end if;

  if v_updated_definition <> v_definition then
    execute v_updated_definition;
  end if;

  with automatic_submission_attempts as (
    select
      submission.id,
      count(distinct case
        when not coalesce(history_submission.is_practice, false)
          then history.id
      end)::integer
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
        case
          when inputs.successful_solvers = 0 then 0
          else inputs.elapsed_minutes
        end,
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

  if public.participant_dynamic_contest_points(100, 0, 2) <> 100
    or public.participant_dynamic_contest_points(100, 1, 2) not in (88, 90)
    or public.participant_dynamic_contest_points(100, 50, 100) not in (88, 90) then
    raise exception 'DYNAMIC_CP_SCORING_ASSERTION_FAILED';
  end if;
end;
$dynamic_cp_award$;

notify pgrst, 'reload schema';