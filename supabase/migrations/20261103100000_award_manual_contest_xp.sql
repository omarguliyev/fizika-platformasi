-- Award manually graded solution points to the participant's profile XP.
-- Existing evaluated submissions are backfilled only once, even if this SQL is rerun.

create table if not exists public.contest_manual_xp_backfill (
  id boolean primary key default true check (id),
  completed_at timestamptz
);
alter table public.contest_manual_xp_backfill enable row level security;
revoke all on table public.contest_manual_xp_backfill
  from public, anon, authenticated, service_role;

do $backfill$
declare
  v_completed_at timestamptz;
begin
  insert into public.contest_manual_xp_backfill (id)
  values (true)
  on conflict (id) do nothing;

  select completed_at
  into v_completed_at
  from public.contest_manual_xp_backfill
  where id = true
  for update;

  if v_completed_at is null then
    update public.contest_submissions as submission
    set xp_awarded = submission.points
    where submission.status = 'evaluated'
      and exists (
        select 1
        from public.contest_attempts as attempt
        join public.contest_questions as contest_question
          on contest_question.contest_id = attempt.contest_id
         and contest_question.question_id = submission.question_id
        where attempt.id = submission.attempt_id
          and contest_question.submission_type = 'solution_required'
      );

    with solution_xp as (
      select attempt.user_id, sum(submission.points)::integer as points
      from public.contest_submissions as submission
      join public.contest_attempts as attempt
        on attempt.id = submission.attempt_id
      join public.contest_questions as contest_question
        on contest_question.contest_id = attempt.contest_id
       and contest_question.question_id = submission.question_id
      where contest_question.submission_type = 'solution_required'
        and submission.status = 'evaluated'
      group by attempt.user_id
    )
    update public.profiles as profile
    set xp = profile.xp + solution_xp.points
    from solution_xp
    where profile.id = solution_xp.user_id;

    update public.contest_manual_xp_backfill
    set completed_at = now()
    where id = true;
  end if;
end;
$backfill$;

create or replace function public.submit_contest_solution(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text,
  p_image_paths text[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_submission_id uuid;
  v_require_images boolean;
  v_max_images integer;
  v_type text;
  v_images jsonb;
  v_old_points integer := 0;
  v_profile_rows integer;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if coalesce(array_length(p_image_paths, 1), 0) > 10 then
    raise exception 'TOO_MANY_IMAGES' using errcode = '22023';
  end if;

  select cq.submission_type, cq.require_solution_images, cq.max_solution_images
  into v_type, v_require_images, v_max_images
  from public.contest_questions cq
  join public.contests c on c.id = cq.contest_id
  where cq.contest_id = p_contest_id
    and cq.question_id = p_question_id
    and c.status = 'PUBLISHED'
    and (c.starts_at is null or c.starts_at <= now())
    and (c.ends_at is null or c.ends_at > now());
  if not found then
    raise exception 'CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_type <> 'solution_required' then
    raise exception 'QUESTION_NOT_SOLUTION_REQUIRED' using errcode = '22023';
  end if;
  if coalesce(array_length(p_image_paths, 1), 0) > v_max_images then
    raise exception 'TOO_MANY_IMAGES' using errcode = '22023';
  end if;
  if v_require_images and coalesce(array_length(p_image_paths, 1), 0) = 0 then
    raise exception 'SOLUTION_IMAGE_REQUIRED' using errcode = '22023';
  end if;
  if p_answer is not null and length(p_answer) > 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(coalesce(p_image_paths, array[]::text[])) path
    where path not like p_contest_id::text || '/' || v_user_id::text || '/' || p_question_id::text || '/%'
  ) then
    raise exception 'INVALID_SOLUTION_IMAGE_PATH' using errcode = '42501';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_image_paths, array[]::text[])) submitted(path)
    where not exists (
      select 1
      from storage.objects stored_object
      where stored_object.bucket_id = 'contest-solutions'
        and stored_object.name = submitted.path
    )
  ) then
    raise exception 'SOLUTION_IMAGE_NOT_FOUND' using errcode = '22023';
  end if;

  select a.id into v_attempt_id
  from public.contest_attempts a
  where a.contest_id = p_contest_id
    and a.user_id = v_user_id
    and a.status = 'in_progress'
  for update;
  if not found then
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;

  select s.points into v_old_points
  from public.contest_submissions s
  where s.attempt_id = v_attempt_id and s.question_id = p_question_id
  for update;
  if not found then
    v_old_points := 0;
  end if;

  v_images := to_jsonb(coalesce(p_image_paths, array[]::text[]));
  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded, status, solution_images, submitted_at
  )
  values (
    v_attempt_id, p_question_id, nullif(trim(coalesce(p_answer, '')), ''),
    false, 0, 0, 'submitted', v_images, now()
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

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images, status, is_correct, points
  )
  values (
    v_submission_id, v_attempt_id, p_question_id,
    nullif(trim(coalesce(p_answer, '')), ''), v_images, 'submitted', false, 0
  );

  update public.profiles as profile
  set xp = greatest(0, profile.xp - v_old_points)
  where profile.id = v_user_id;
  get diagnostics v_profile_rows = row_count;
  if v_profile_rows <> 1 then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.contest_attempts a
  set score = greatest(0, a.score - v_old_points)
  where a.id = v_attempt_id;

  return jsonb_build_object('status', 'submitted', 'submissionId', v_submission_id);
end;
$function$;

revoke all on function public.submit_contest_solution(uuid, uuid, text, text[]) from public, anon;
grant execute on function public.submit_contest_solution(uuid, uuid, text, text[]) to authenticated;

create or replace function public.grade_contest_solution(
  p_submission_id uuid,
  p_rubric_scores jsonb,
  p_evaluator_comment text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_question_id uuid;
  v_attempt_id uuid;
  v_max_points integer;
  v_old_points integer;
  v_rubric jsonb;
  v_score bigint := 0;
  v_index integer;
  v_criterion_max numeric;
  v_criterion_score numeric;
  v_rubric_total bigint := 0;
  v_profile_rows integer;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rubric_scores) is distinct from 'array' then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;
  if p_evaluator_comment is not null and length(p_evaluator_comment) > 5000 then
    raise exception 'COMMENT_TOO_LONG' using errcode = '22023';
  end if;

  select s.attempt_id into v_attempt_id
  from public.contest_submissions s
  where s.id = p_submission_id;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND_OR_ALREADY_EVALUATED' using errcode = 'P0002';
  end if;
  perform 1
  from public.contest_attempts a
  where a.id = v_attempt_id
  for update;

  select s.question_id, s.points, cq.points, cq.grading_rubric
  into v_question_id, v_old_points, v_max_points, v_rubric
  from public.contest_submissions s
  join public.contest_attempts a on a.id = s.attempt_id
  join public.contest_questions cq on cq.contest_id = a.contest_id and cq.question_id = s.question_id
  where s.id = p_submission_id and s.status <> 'evaluated'
  for update of s;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND_OR_ALREADY_EVALUATED' using errcode = 'P0002';
  end if;
  if jsonb_typeof(v_rubric) is distinct from 'array' then
    raise exception 'INVALID_RUBRIC' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rubric_scores) <> jsonb_array_length(v_rubric) then
    raise exception 'RUBRIC_SCORE_COUNT_MISMATCH' using errcode = '22023';
  end if;
  if jsonb_array_length(v_rubric) = 0 then
    raise exception 'MISSING_GRADING_RUBRIC' using errcode = '22023';
  end if;
  for v_index in 0..jsonb_array_length(v_rubric) - 1 loop
    if jsonb_typeof(v_rubric -> v_index) is distinct from 'object'
      or jsonb_typeof(p_rubric_scores -> v_index) is distinct from 'object'
      or nullif(btrim(v_rubric -> v_index ->> 'criterion'), '') is null
      or coalesce(v_rubric -> v_index ->> 'points', '') !~ '^[0-9]+$'
      or coalesce(p_rubric_scores -> v_index ->> 'points', '') !~ '^[0-9]+$' then
      raise exception 'INVALID_RUBRIC_OR_SCORE' using errcode = '22023';
    end if;
    v_criterion_max := (v_rubric -> v_index ->> 'points')::numeric;
    v_criterion_score := (p_rubric_scores -> v_index ->> 'points')::numeric;
    if v_criterion_max > v_max_points
      or v_criterion_score < 0
      or v_criterion_score > v_criterion_max then
      raise exception 'SCORE_EXCEEDS_CRITERION' using errcode = '22023';
    end if;
    v_rubric_total := v_rubric_total + v_criterion_max::bigint;
    v_score := v_score + v_criterion_score::integer;
  end loop;
  if v_rubric_total <> v_max_points or v_score > v_max_points then
    raise exception 'SCORE_EXCEEDS_MAXIMUM' using errcode = '22023';
  end if;

  update public.contest_submissions
  set status = 'evaluated',
      is_correct = (v_score = v_max_points),
      points = v_score::integer,
      xp_awarded = v_score::integer,
      rubric_scores = p_rubric_scores,
      evaluator_comment = nullif(trim(coalesce(p_evaluator_comment, '')), ''),
      evaluated_by = auth.uid(),
      evaluated_at = now()
  where id = p_submission_id;

  update public.profiles as profile
  set xp = greatest(0, profile.xp - v_old_points + v_score::integer)
  from public.contest_attempts as attempt
  where attempt.id = v_attempt_id
    and profile.id = attempt.user_id;
  get diagnostics v_profile_rows = row_count;
  if v_profile_rows <> 1 then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;

  update public.contest_attempts
  set score = greatest(0, score - v_old_points + v_score::integer)
  where id = v_attempt_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images, status, is_correct, points, rubric_scores
  )
  select s.id, s.attempt_id, s.question_id, s.answer, s.solution_images, s.status, s.is_correct, s.points, s.rubric_scores
  from public.contest_submissions s
  where s.id = p_submission_id;

  return jsonb_build_object('status', 'evaluated', 'points', v_score);
end;
$function$;

revoke all on function public.grade_contest_solution(uuid, jsonb, text) from public, anon;
grant execute on function public.grade_contest_solution(uuid, jsonb, text) to authenticated;

notify pgrst, 'reload schema';