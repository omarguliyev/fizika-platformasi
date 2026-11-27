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
  select public.participant_dynamic_contest_points(
    question.points,
    (
      select count(distinct attempt.user_id)::integer
      from public.contest_submissions as submission
      join public.contest_attempts as attempt
        on attempt.id = submission.attempt_id
      where attempt.contest_id = p_contest_id
        and submission.question_id = p_question_id
        and submission.status = 'evaluated'
        and not submission.is_practice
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

revoke all on function public.calculate_dynamic_cp(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.calculate_dynamic_cp(uuid, uuid)
  to authenticated, service_role;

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
  select
    contest_question.question_id,
    count(distinct attempt.user_id) filter (
      where submission.status = 'evaluated'
        and submission.is_correct
        and not submission.is_practice
    ),
    count(distinct attempt.user_id) filter (
      where submission.status = 'evaluated'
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

revoke all on function public.get_contest_question_progress_stats(uuid)
  from public, anon, authenticated;
grant execute on function public.get_contest_question_progress_stats(uuid)
  to anon, authenticated, service_role;

do $writer_based_cp_assertions$
declare
  v_dynamic_cp_definition text := pg_get_functiondef(
    'public.calculate_dynamic_cp(uuid,uuid)'::regprocedure
  );
  v_progress_stats_definition text := pg_get_functiondef(
    'public.get_contest_question_progress_stats(uuid)'::regprocedure
  );
begin
  if v_dynamic_cp_definition ~ 'submission\.is_correct[[:space:]]*=[[:space:]]*true'
    or position('not submission.is_practice' in v_dynamic_cp_definition) = 0 then
    raise exception 'DYNAMIC_CP_MUST_COUNT_WRONG_OFFICIAL_ATTEMPTS';
  end if;
  if position('written_count' in v_progress_stats_definition) = 0
    or position('not submission.is_practice' in v_progress_stats_definition) = 0 then
    raise exception 'CONTEST_WRITTEN_COUNT_STATISTICS_MISSING';
  end if;
  if public.participant_dynamic_contest_points(100, 0, 2) <> 100
    or public.participant_dynamic_contest_points(100, 1, 2) <> 92
    or public.participant_dynamic_contest_points(100, 2, 2) <> 83 then
    raise exception 'PARTICIPANT_CP_WRITER_COUNT_ASSERTION_FAILED';
  end if;
end;
$writer_based_cp_assertions$;

notify pgrst, 'reload schema';