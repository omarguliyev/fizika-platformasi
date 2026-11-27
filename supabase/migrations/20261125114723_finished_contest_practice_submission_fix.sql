-- Treat finalized contests as practice and reuse the participant's completed
-- attempt instead of trying to create a second active attempt.
begin;

do $finished_contest_practice$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text,text)'::regprocedure
  );
  v_definition := replace(v_definition, chr(13) || chr(10), chr(10));

  v_old := $source$
  v_ends_at timestamptz;
  v_duration_seconds integer;
$source$;
  v_new := $source$
  v_ends_at timestamptz;
  v_contest_status text;
  v_finalized_at timestamptz;
  v_duration_seconds integer;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest timing declarations';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select contest.starts_at, contest.ends_at, contest.progression_enabled
  into v_starts_at, v_ends_at, v_progression_enabled
$source$;
  v_new := $source$
  select contest.starts_at, contest.ends_at, contest.progression_enabled,
         contest.status::text, contest.finalized_at
  into v_starts_at, v_ends_at, v_progression_enabled,
       v_contest_status, v_finalized_at
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest metadata lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  if v_starts_at is not null and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
$source$;
  v_new := $source$
  v_is_practice := v_contest_status = 'COMPLETED'
    or v_finalized_at is not null
    or (v_ends_at is not null and now() > v_ends_at);

  if not v_is_practice
     and v_starts_at is not null
     and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest practice-mode initialization';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and attempt.status = 'in_progress'
  for update;
$source$;
  v_new := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and (attempt.status = 'in_progress' or v_is_practice)
  order by case when attempt.status = 'in_progress' then 0 else 1 end,
           attempt.started_at desc,
           attempt.id
  limit 1
  for update;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest attempt lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  -- Determine practice mode: submission after contest end time
  v_is_practice := v_ends_at is not null and now() > v_ends_at;
$source$;
  v_new := $source$
  -- Practice mode was determined before selecting an attempt.
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest practice-mode check';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end;
$finished_contest_practice$;

do $finished_practice_rpc$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_practice_answer(uuid,uuid,text)'::regprocedure
  );
  v_definition := replace(v_definition, chr(13) || chr(10), chr(10));

  v_old := $source$
  v_ends_at timestamptz;
  v_submission_type text;
$source$;
  v_new := $source$
  v_ends_at timestamptz;
  v_contest_status text;
  v_finalized_at timestamptz;
  v_submission_type text;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate practice RPC timing declarations';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select contest.ends_at
  into v_ends_at
$source$;
  v_new := $source$
  select contest.ends_at, contest.status::text, contest.finalized_at
  into v_ends_at, v_contest_status, v_finalized_at
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate practice RPC contest lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  if v_ends_at is null or now() <= v_ends_at then
    raise exception 'CONTEST_NOT_ENDED' using errcode = '22023';
  end if;
$source$;
  v_new := $source$
  if v_contest_status <> 'COMPLETED'
     and v_finalized_at is null
     and (v_ends_at is null or now() <= v_ends_at) then
    raise exception 'CONTEST_NOT_ENDED' using errcode = '22023';
  end if;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate practice RPC contest-end check';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and attempt.status = 'in_progress'
  for update;
$source$;
  v_new := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
  order by case when attempt.status = 'in_progress' then 0 else 1 end,
           attempt.started_at desc,
           attempt.id
  limit 1
  for update;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate practice RPC attempt lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end;
$finished_practice_rpc$;

do $finished_solution_practice$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_solution(uuid,uuid,text,text[])'::regprocedure
  );
  v_definition := replace(v_definition, chr(13) || chr(10), chr(10));

  v_old := $source$
  v_progression_enabled boolean;
$source$;
  v_new := $source$
  v_progression_enabled boolean;
  v_contest_status text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_finalized_at timestamptz;
  v_is_practice boolean := false;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC contest declarations';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
         contest.progression_enabled
  into v_type, v_require_images, v_max_images, v_progression_enabled
  from public.contest_questions as question
  join public.contests as contest on contest.id = question.contest_id
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id
    and contest.status = 'PUBLISHED'
    and (contest.starts_at is null or contest.starts_at <= now())
    and (contest.ends_at is null or contest.ends_at > now());
$source$;
  v_new := $source$
         contest.progression_enabled,
         contest.status::text,
         contest.starts_at,
         contest.ends_at,
         contest.finalized_at
  into v_type, v_require_images, v_max_images, v_progression_enabled,
       v_contest_status, v_starts_at, v_ends_at, v_finalized_at
  from public.contest_questions as question
  join public.contests as contest on contest.id = question.contest_id
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id
    and contest.status in ('PUBLISHED', 'COMPLETED');
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC contest lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  if not found then
    raise exception 'CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
$source$;
  v_new := $source$
  if not found then
    raise exception 'CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
  v_is_practice := v_contest_status = 'COMPLETED'
    or v_finalized_at is not null
    or (v_ends_at is not null and now() > v_ends_at);
  if not v_is_practice
     and v_starts_at is not null
     and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC contest timing check';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id
    and attempt.user_id = v_user_id
    and attempt.status = 'in_progress'
  for update;
  if not found then
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;
$source$;
  v_new := $source$
  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id
    and attempt.user_id = v_user_id
    and (attempt.status = 'in_progress' or v_is_practice)
  order by case when attempt.status = 'in_progress' then 0 else 1 end,
           attempt.started_at desc,
           attempt.id
  limit 1
  for update;
  if not found then
    if not v_is_practice then
      raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
    end if;
    insert into public.contest_attempts (user_id, contest_id, status)
    values (v_user_id, p_contest_id, 'in_progress')
    returning id into v_attempt_id;
  end if;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC attempt lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  select submission.points into v_old_points
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
  for update;
$source$;
  v_new := $source$
  select submission.points into v_old_points
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and not submission.is_practice
  order by submission.submitted_at desc, submission.id desc
  limit 1
  for update;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC previous submission lookup';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
    attempt_id, question_id, answer, is_correct, points, xp_awarded,
    status, solution_images, submitted_at
$source$;
  v_new := $source$
    attempt_id, question_id, answer, is_correct, points, xp_awarded,
    status, solution_images, is_practice, submitted_at
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC submission columns';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
    'submitted',
    v_images,
    now()
  )
  on conflict (attempt_id, question_id) do update
    set answer = excluded.answer,
        is_correct = false,
        points = 0,
        xp_awarded = 0,
        status = 'submitted',
        solution_images = excluded.solution_images,
        evaluator_comment = null,
        evaluated_by = null,
        evaluated_at = null,
        submitted_at = now()
  returning id into v_submission_id;
$source$;
  v_new := $source$
    'submitted',
    v_images,
    v_is_practice,
    now()
  )
  returning id into v_submission_id;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC submission insert';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  null;

  update public.contest_attempts
  set score = greatest(0, score - v_old_points)
  where id = v_attempt_id;
$source$;
  v_new := $source$
  if not v_is_practice then
    update public.contest_attempts
    set score = greatest(0, score - v_old_points)
    where id = v_attempt_id;
  end if;
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC score adjustment';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
  return jsonb_build_object('status', 'submitted', 'submissionId', v_submission_id);
$source$;
  v_new := $source$
  return jsonb_build_object(
    'status', 'submitted',
    'submissionId', v_submission_id,
    'isPractice', v_is_practice
  );
$source$;
  v_old := regexp_replace(btrim(v_old, E'\r\n'), E'(?m)^ ', '');
  v_new := regexp_replace(btrim(v_new, E'\r\n'), E'(?m)^ ', '');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution RPC result';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end;
$finished_solution_practice$;

drop policy if exists "Published contest questions are viewable"
  on public.contest_questions;
drop policy if exists "Published and completed contest questions are viewable"
  on public.contest_questions;
create policy "Published and completed contest questions are viewable"
  on public.contest_questions for select
  using (
    exists (
      select 1
      from public.contests as contest
      where contest.id = contest_id
        and contest.status in ('PUBLISHED', 'COMPLETED')
    )
    or public.is_admin()
  );

drop policy if exists "Participants and admins can read contest choices"
  on public.contest_question_choices;
create policy "Participants and admins can read contest choices"
  on public.contest_question_choices for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1
      from public.contests as contest
      join public.contest_questions as question
        on question.contest_id = contest.id
      where contest.id = public.contest_question_choices.contest_id
        and question.question_id = public.contest_question_choices.question_id
        and (
          contest.status = 'COMPLETED'
          or contest.finalized_at is not null
          or (contest.ends_at is not null and contest.ends_at < now())
          or (
            contest.status = 'PUBLISHED'
            and (contest.starts_at is null or contest.starts_at <= now())
            and (contest.ends_at is null or contest.ends_at > now())
            and exists (
              select 1
              from public.contest_attempts as attempt
              where attempt.contest_id = contest.id
                and attempt.user_id = (select auth.uid())
                and attempt.status = 'in_progress'
            )
          )
        )
    )
  );

drop policy if exists "Participants upload their own contest solution images"
  on storage.objects;
create policy "Participants upload their own contest solution images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'contest-solutions'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and exists (
      select 1
      from public.contests as contest
      join public.contest_questions as question
        on question.contest_id = contest.id
      where contest.id::text = (storage.foldername(name))[1]
        and question.question_id::text = (storage.foldername(name))[3]
        and question.submission_type = 'solution_required'
        and contest.status in ('PUBLISHED', 'COMPLETED')
        and (
          contest.status = 'COMPLETED'
          or contest.finalized_at is not null
          or (contest.ends_at is not null and contest.ends_at < now())
          or (
            contest.status = 'PUBLISHED'
            and (contest.starts_at is null or contest.starts_at <= now())
            and (contest.ends_at is null or contest.ends_at > now())
            and exists (
              select 1
              from public.contest_attempts as attempt
              where attempt.contest_id = contest.id
                and attempt.user_id = (select auth.uid())
                and attempt.status = 'in_progress'
            )
          )
        )
    )
  );

notify pgrst, 'reload schema';

commit;