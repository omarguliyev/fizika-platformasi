create or replace function public.prevent_solved_contest_question_resubmission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_contest_id uuid;
begin
  select attempt.user_id, attempt.contest_id
  into v_user_id, v_contest_id
  from public.contest_attempts as attempt
  where attempt.id = new.attempt_id;

  if not found then
    raise exception 'CONTEST_ATTEMPT_NOT_FOUND' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(
      v_user_id::text || ':' || v_contest_id::text || ':' || new.question_id::text,
      0
    )
  );

  if exists (
    select 1
    from public.contest_submissions as existing
    join public.contest_attempts as attempt on attempt.id = existing.attempt_id
    where attempt.user_id = v_user_id
      and attempt.contest_id = v_contest_id
      and existing.question_id = new.question_id
      and existing.is_correct
      and (tg_op <> 'UPDATE' or existing.id <> new.id)
  ) then
    raise exception 'QUESTION_ALREADY_SOLVED' using errcode = '23505';
  end if;

  return new;
end;
$function$;

revoke all on function public.prevent_solved_contest_question_resubmission()
  from public, anon, authenticated;

drop trigger if exists prevent_solved_contest_question_resubmission
  on public.contest_submissions;
create trigger prevent_solved_contest_question_resubmission
  before insert or update of attempt_id, question_id, is_correct
  on public.contest_submissions
  for each row
  execute function public.prevent_solved_contest_question_resubmission();