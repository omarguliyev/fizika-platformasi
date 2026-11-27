alter table public.contest_attempts
  add column if not exists eligible_participant_snapshot integer;

create unique index if not exists idx_contest_attempts_user_contest
  on public.contest_attempts (contest_id, user_id);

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
    ceil(coalesce(p_initial_points, 0)::numeric * 0.8)::integer,
    least(
      greatest(coalesce(p_initial_points, 0), 0),
      round(
        greatest(coalesce(p_initial_points, 0), 0)::numeric
        * (1 - 0.2 * least(
          greatest(coalesce(p_successful_solvers, 0), 0),
          greatest(coalesce(p_participant_count, 0), 0)
        )::numeric / greatest(coalesce(p_participant_count, 0), 1))
      )::integer
    )
  )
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
  select public.participant_dynamic_contest_points(
    question.points,
    (
      select count(distinct attempt.user_id)::integer
      from public.contest_submissions submission
      join public.contest_attempts attempt on attempt.id = submission.attempt_id
      where attempt.contest_id = p_contest_id
        and submission.question_id = p_question_id
        and submission.status = 'evaluated'
        and submission.is_correct
        and not submission.is_practice
    ),
    (
      select count(distinct attempt.user_id)::integer
      from public.contest_attempts attempt
      where attempt.contest_id = p_contest_id
    )
  )
  from public.contest_questions question
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id
$function$;

revoke all on function public.participant_dynamic_contest_points(integer, integer, integer)
  from public, anon;
grant execute on function public.participant_dynamic_contest_points(integer, integer, integer)
  to authenticated, service_role;

revoke all on function public.calculate_dynamic_cp(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.calculate_dynamic_cp(uuid, uuid)
  to authenticated, service_role;

create or replace function public.contest_point_score(
  p_initial_points integer,
  p_successful_solvers integer,
  p_participant_count integer,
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
      0,
      public.participant_dynamic_contest_points(
        p_initial_points,
        p_successful_solvers,
        p_participant_count
      ) - 100 * greatest(coalesce(p_wrong_attempts, 0), 0)
    )
  end
$function$;

revoke all on function public.contest_point_score(
  integer, integer, integer, integer, boolean
) from public, anon;
grant execute on function public.contest_point_score(
  integer, integer, integer, integer, boolean
) to authenticated, service_role;

notify pgrst, 'reload schema';
