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
        and history.is_correct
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
        and submission.is_correct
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

create or replace function public.calculate_dynamic_cp(
  p_contest_id uuid,
  p_question_id uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $function$
  with correct_writers as (
    select
      attempt.contest_id,
      submission.question_id,
      attempt.user_id
    from public.contest_submissions as submission
    join public.contest_attempts as attempt
      on attempt.id = submission.attempt_id
    where submission.status = 'evaluated'
      and submission.is_correct
      and not submission.is_practice
      and attempt.contest_id = p_contest_id
      and submission.question_id = p_question_id

    union

    select
      attempt.contest_id,
      history.question_id,
      attempt.user_id
    from public.contest_submission_history as history
    join public.contest_attempts as attempt
      on attempt.id = history.attempt_id
    where history.status = 'evaluated'
      and history.is_correct
      and not history.is_practice
      and attempt.contest_id = p_contest_id
      and history.question_id = p_question_id
  )
  select public.participant_dynamic_contest_points(
    question.points,
    (
      select count(distinct writer.user_id)::integer
      from correct_writers as writer
      where writer.contest_id = p_contest_id
        and writer.question_id = p_question_id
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

create or replace function public.get_contest_question_progress_stats(p_contest_id uuid)
returns table (
  question_id uuid,
  correct_count bigint,
  written_count bigint,
  participant_count bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  with correct_writers as (
    select
      attempt.contest_id,
      submission.question_id,
      attempt.user_id
    from public.contest_submissions as submission
    join public.contest_attempts as attempt
      on attempt.id = submission.attempt_id
    where submission.status = 'evaluated'
      and submission.is_correct
      and not submission.is_practice
      and attempt.contest_id = p_contest_id

    union

    select
      attempt.contest_id,
      history.question_id,
      attempt.user_id
    from public.contest_submission_history as history
    join public.contest_attempts as attempt
      on attempt.id = history.attempt_id
    where history.status = 'evaluated'
      and history.is_correct
      and not history.is_practice
      and attempt.contest_id = p_contest_id
  )
  select
    contest_question.question_id,
    count(distinct attempt.user_id) filter (
      where writer.user_id is not null
    ),
    count(distinct attempt.user_id) filter (
      where writer.user_id is not null
    ),
    count(distinct attempt.user_id)
  from public.contest_questions as contest_question
  join public.contests as contest
    on contest.id = contest_question.contest_id
  left join public.contest_attempts as attempt
    on attempt.contest_id = contest.id
  left join correct_writers as writer
    on writer.contest_id = contest.id
   and writer.question_id = contest_question.question_id
   and writer.user_id = attempt.user_id
  where contest.id = p_contest_id
    and (
      contest.status in ('PUBLISHED', 'COMPLETED')
      or exists (
        select 1
        from public.profiles as profile
        where profile.id = (select auth.uid())
          and profile.role = 'admin'
      )
    )
  group by contest_question.question_id;
$function$;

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
      and history.is_correct
      and not history.is_practice

    union all

    select
      submission.attempt_id,
      submission.question_id,
      submission.submitted_at
    from public.contest_submissions as submission
    where submission.status = 'evaluated'
      and submission.is_correct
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

do $correct_writer_assertions$
declare
  v_award_definition text := pg_get_functiondef(
    'public.contest_award_dynamic_cp(uuid,uuid,uuid)'::regprocedure
  );
  v_dynamic_definition text := pg_get_functiondef(
    'public.calculate_dynamic_cp(uuid,uuid)'::regprocedure
  );
  v_progress_definition text := pg_get_functiondef(
    'public.get_contest_question_progress_stats(uuid)'::regprocedure
  );
begin
  if position('and history.is_correct' in v_award_definition) = 0
    or position('and submission.is_correct' in v_award_definition) = 0
    or position('history.is_correct' in v_dynamic_definition) = 0
    or position('submission.is_correct' in v_dynamic_definition) = 0
    or position('correct_writers' in v_progress_definition) = 0 then
    raise exception 'CONTEST_CP_WRITERS_MUST_HAVE_CORRECT_SUBMISSIONS';
  end if;
  if public.participant_dynamic_contest_points(100, 0, 2) <> 100
    or public.participant_dynamic_contest_points(100, 1, 2) <> 92
    or public.participant_dynamic_contest_points(200, 1, 2) <> 183 then
    raise exception 'CONTEST_CP_WRITER_FORMULA_ASSERTION_FAILED';
  end if;
end;
$correct_writer_assertions$;

notify pgrst, 'reload schema';