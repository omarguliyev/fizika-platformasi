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
      ceil(p_initial_points::numeric * 0.3)::integer,
      least(
        p_initial_points,
        p_initial_points
          - floor(
              (120::numeric * p_initial_points::numeric
                * floor(greatest(coalesce(p_elapsed_minutes, 0), 0))::numeric)
              / (250::numeric * greatest(coalesce(p_contest_duration_minutes, 1), 1))
            )::integer
          - 100 * greatest(coalesce(p_wrong_attempts, 0), 0)
      )
    )
  end;
$function$;

revoke all on function public.contest_point_score(
  integer, numeric, integer, integer, boolean
) from public, anon;
grant execute on function public.contest_point_score(
  integer, numeric, integer, integer, boolean
) to authenticated, service_role;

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

revoke all on function public.contest_point_score(
  integer, numeric, integer, boolean
) from public, anon;
grant execute on function public.contest_point_score(
  integer, numeric, integer, boolean
) to authenticated, service_role;

do $patch_submit$
declare
  v_definition text;
begin
  if to_regprocedure('public.submit_contest_answer(uuid,uuid,text,text)') is null then
    return;
  end if;
  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_definition := regexp_replace(
    v_definition,
    '(public\.contest_point_score\(\s*v_question_points\s*,\s*v_time_elapsed_seconds::numeric\s*/\s*60\.0\s*,)\s*0\s*,\s*true\s*\)',
    '\1 coalesce((select contest.original_duration_minutes from public.contests as contest where contest.id = p_contest_id), 120), 0, true)',
    'g'
  );
  v_definition := regexp_replace(
    v_definition,
    '(public\.contest_point_score\(\s*v_question_points\s*,\s*v_time_elapsed_seconds::numeric\s*/\s*60\.0\s*,)\s*v_wrong_attempts\s*,\s*v_is_correct\s*\)',
    '\1 coalesce((select contest.original_duration_minutes from public.contests as contest where contest.id = p_contest_id), 120), v_wrong_attempts, v_is_correct)',
    'g'
  );
  v_definition := replace(v_definition, 'CREATE OR REPLACE FUNCTION', 'create or replace function');
  execute v_definition;
end;
$patch_submit$;

notify pgrst, 'reload schema';
