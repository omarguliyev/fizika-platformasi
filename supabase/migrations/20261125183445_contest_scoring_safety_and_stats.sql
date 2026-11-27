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

create or replace function public.contest_attempt_total_points(p_attempt_id uuid)
returns integer
language sql
stable
set search_path = ''
as $function$
  select coalesce(sum(question_score.points), 0)::integer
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
        )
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

create or replace function public.get_contest_stats(p_contest_ids uuid[])
returns table (
  contest_id uuid,
  question_count bigint,
  participant_count bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    contest.id,
    count(distinct contest_question.id),
    count(distinct attempt.user_id)
  from public.contests as contest
  left join public.contest_questions as contest_question
    on contest_question.contest_id = contest.id
  left join public.contest_attempts as attempt
    on attempt.contest_id = contest.id
  where contest.id = any (p_contest_ids)
    and (
      contest.status in ('PUBLISHED', 'COMPLETED')
      or exists (
        select 1
        from public.profiles as profile
        where profile.id = (select auth.uid())
          and profile.role = 'admin'
      )
    )
  group by contest.id;
$function$;

create or replace function public.get_contest_question_stats(p_contest_id uuid)
returns table (
  question_id uuid,
  correct_count bigint,
  participant_count bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    contest_question.question_id,
    count(distinct attempt.user_id) filter (
      where submission.status = 'evaluated'
        and submission.is_correct
        and not submission.is_practice
    ),
    count(distinct attempt.user_id)
  from public.contest_questions as contest_question
  join public.contests as contest
    on contest.id = contest_question.contest_id
  left join public.contest_attempts as attempt
    on attempt.contest_id = contest.id
  left join public.contest_submissions as submission
    on submission.attempt_id = attempt.id
   and submission.question_id = contest_question.question_id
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

revoke all on function public.get_contest_question_stats(uuid)
  from public, anon, authenticated;
grant execute on function public.get_contest_question_stats(uuid)
  to anon, authenticated;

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

do $scoring_assertions$
begin
  if public.contest_point_score(100, 0, 0, true) <> 100
    or public.contest_point_score(500, 10, 1, true) <> 430
    or public.contest_point_score(500, 20, 2, true) <> 360
    or public.contest_point_score(500, 180, 0, true) <> 150
    or public.contest_point_score(500, 1000, 20, true) <> 150
    or public.contest_point_score(100, 500, 0, true) <> 30
    or public.contest_point_score(100, 0, 0, false) <> 0 then
    raise exception 'CONTEST_POINT_SCORING_ASSERTION_FAILED';
  end if;
end;
$scoring_assertions$;

notify pgrst, 'reload schema';