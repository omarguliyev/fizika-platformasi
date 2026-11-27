-- Keep active submissions compatible with the request-id unique index and
-- allow unlimited post-contest practice without erasing a prior solved state.
begin;

alter table public.contest_submissions
  drop constraint if exists contest_submissions_attempt_id_question_id_key;

create unique index if not exists idx_contest_submissions_attempt_question_request
  on public.contest_submissions(attempt_id, question_id, request_id)
  where request_id is not null and is_practice = false;

do $submission_conflict_fix$
declare
  v_definition text;
  v_conflict_start integer;
  v_returning_start integer;
  v_block_end integer;
  v_returning_marker constant text := 'returning id into v_submission_id;';
  v_replacement constant text :=
    'on conflict (attempt_id, question_id, request_id) ' ||
    'where request_id is not null and is_practice = false do nothing' ||
    E'\n    returning id into v_submission_id;' ||
    E'\n    if v_submission_id is null then' ||
    E'\n      raise exception ''SUBMISSION_REQUEST_ID_REUSED'' using errcode = ''23505'';' ||
    E'\n    end if;';
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_conflict_start := strpos(
    v_definition,
    'on conflict (attempt_id, question_id) do update'
  );

  if v_conflict_start > 0 then
    v_returning_start := strpos(
      substr(v_definition, v_conflict_start),
      v_returning_marker
    );
    if v_returning_start = 0 then
      raise exception 'Could not locate active submission RETURNING clause';
    end if;

    v_block_end :=
      v_conflict_start + v_returning_start + length(v_returning_marker) - 2;
    v_definition :=
      substr(v_definition, 1, v_conflict_start - 1) ||
      v_replacement ||
      substr(v_definition, v_block_end + 1);
    execute v_definition;
  elsif strpos(
    v_definition,
    'on conflict (attempt_id, question_id, request_id)'
  ) = 0 then
    v_returning_start := strpos(v_definition, v_returning_marker);
    if v_returning_start = 0 then
      raise exception 'Could not locate active submission RETURNING clause';
    end if;

    v_definition :=
      substr(v_definition, 1, v_returning_start - 1) ||
      v_replacement ||
      substr(
        v_definition,
        v_returning_start + length(v_returning_marker)
      );
    execute v_definition;
  end if;
end;
$submission_conflict_fix$;

create or replace function public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select public.submit_contest_answer(
    p_contest_id,
    p_question_id,
    p_answer,
    gen_random_uuid()::text
  );
$function$;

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
  if coalesce(new.is_practice, false) then
    return new;
  end if;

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

commit;