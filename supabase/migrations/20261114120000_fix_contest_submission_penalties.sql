alter table public.contest_reward_settings
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);

alter table public.contest_reward_snapshots
  add column if not exists wrong_answer_penalty integer not null default 100
    check (wrong_answer_penalty between 0 and 1000);

update public.contest_reward_settings
set wrong_answer_penalty = 100
where id = true and wrong_answer_penalty is null;

update public.contest_reward_snapshots
set wrong_answer_penalty = 100
where wrong_answer_penalty is null;

alter table public.contest_submissions
  drop constraint if exists contest_submissions_attempt_id_question_id_key;

create or replace function public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_progression_enabled boolean;
  v_starting_xp integer;
  v_question_points integer;
  v_accepted_answers text;
  v_tolerance numeric;
  v_submission_type text;
  v_is_correct boolean := false;
  v_penalty integer := 100;
  v_wrong_attempts integer := 0;
  v_participant_count integer;
  v_solved_count integer;
  v_xp_awarded integer := 0;
  v_points_awarded integer := 0;
  v_total_xp integer;
  v_submission_id uuid;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  select contest.starts_at, contest.ends_at, contest.progression_enabled
  into v_starts_at, v_ends_at, v_progression_enabled
  from public.contests as contest
  where contest.id = p_contest_id
    and contest.status = 'PUBLISHED';
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_starts_at is not null and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;
  if v_ends_at is not null and v_ends_at <= now() then
    raise exception 'CONTEST_ENDED' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and attempt.status = 'in_progress'
  for update;
  if not found then
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;

  select question.starting_xp,
         question.points,
         answer_key.accepted_answers,
         answer_key.tolerance,
         question.submission_type
  into v_starting_xp, v_question_points, v_accepted_answers, v_tolerance, v_submission_type
  from public.contest_questions as question
  left join public.contest_question_answer_keys as answer_key
    on answer_key.contest_id = question.contest_id
   and answer_key.question_id = question.question_id
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_submission_type = 'solution_required' then
    raise exception 'SOLUTION_UPLOAD_REQUIRED' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.contest_submissions as submission
    where submission.attempt_id = v_attempt_id
      and submission.question_id = p_question_id
      and submission.is_correct = true
  ) then
    raise exception 'QUESTION_ALREADY_SOLVED' using errcode = '23505';
  end if;

  if v_submission_type in ('multiple_choice', 'multiple_select') then
    select count(*) > 0
      and count(choice.id) = count(*)
      and count(distinct choice.id) = count(*)
      and bool_and(coalesce(key.is_correct, false))
      and case
        when v_submission_type = 'multiple_choice' then count(*) = 1
        else count(*) = (
          select count(*)
          from public.contest_question_choices as correct_choice
          join public.contest_question_choice_keys as correct_key
            on correct_key.choice_id = correct_choice.id
          where correct_choice.contest_id = p_contest_id
            and correct_choice.question_id = p_question_id
            and correct_key.is_correct
        )
      end
    into v_is_correct
    from unnest(string_to_array(trim(p_answer), ',')) as selected(choice_id)
    left join public.contest_question_choices as choice
      on choice.id::text = btrim(selected.choice_id)
     and choice.contest_id = p_contest_id
     and choice.question_id = p_question_id
    left join public.contest_question_choice_keys as key
      on key.choice_id = choice.id;
  else
    v_is_correct := exists (
      select 1
      from unnest(string_to_array(coalesce(v_accepted_answers, ''), E'\n')) accepted(answer)
      where lower(normalize(regexp_replace(trim(accepted.answer), '\s+', ' ', 'g'), NFC))
          = lower(normalize(regexp_replace(trim(p_answer), '\s+', ' ', 'g'), NFC))
        or (
          trim(p_answer) ~ '^-?[0-9]+([.,][0-9]+)?$'
          and trim(accepted.answer) ~ '^-?[0-9]+([.,][0-9]+)?$'
          and abs(
            replace(trim(p_answer), ',', '.')::numeric
            - replace(trim(accepted.answer), ',', '.')::numeric
          ) <= coalesce(v_tolerance, 0)
        )
    );
  end if;

  select coalesce(settings.wrong_answer_penalty, 100)
  into v_penalty
  from public.contest_reward_settings as settings
  where settings.id = true;
  v_penalty := coalesce(v_penalty, 100);

  select count(*)::integer into v_wrong_attempts
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.is_correct = false;

  select count(*)::integer into v_participant_count
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id;

  select count(*)::integer into v_solved_count
  from public.contest_submissions as submission
  join public.contest_attempts as attempt on attempt.id = submission.attempt_id
  where attempt.contest_id = p_contest_id
    and submission.question_id = p_question_id
    and submission.is_correct;

  if v_is_correct and not v_progression_enabled then
    v_xp_awarded := greatest(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count)::numeric
        / greatest(v_participant_count, 1))::integer
    );
  end if;

  if v_is_correct and v_progression_enabled then
    v_points_awarded := greatest(0, v_question_points - (v_wrong_attempts * v_penalty));
  elsif v_is_correct then
    v_points_awarded := v_xp_awarded;
  else
    v_points_awarded := 0;
  end if;

  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded, status, submitted_at
  )
  values (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct, v_points_awarded,
    v_xp_awarded, 'evaluated', now()
  )
  returning id into v_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points
  )
  select submission.id, submission.attempt_id, submission.question_id,
         submission.answer, submission.status, submission.is_correct, submission.points
  from public.contest_submissions as submission
  where submission.id = v_submission_id;

  if v_is_correct and v_xp_awarded > 0 then
    update public.profiles
    set xp = xp + v_xp_awarded
    where id = v_user_id
    returning xp into v_total_xp;
  else
    select profile.xp into v_total_xp
    from public.profiles as profile
    where profile.id = v_user_id;
  end if;

  if v_is_correct then
    update public.contest_attempts
    set score = score + v_points_awarded
    where id = v_attempt_id;
  end if;

  return jsonb_build_object(
    'isCorrect', v_is_correct,
    'xpAwarded', v_xp_awarded,
    'pointsAwarded', v_points_awarded,
    'progressionEnabled', v_progression_enabled,
    'totalXp', coalesce(v_total_xp, 0),
    'correctCount', v_solved_count + case when v_is_correct then 1 else 0 end,
    'participantCount', v_participant_count,
    'currentXp', case
      when v_progression_enabled then v_question_points
      else greatest(
        1,
        round(v_starting_xp * (v_participant_count - v_solved_count
          - case when v_is_correct then 1 else 0 end)::numeric
          / greatest(v_participant_count, 1))::integer
      )
    end
  );
end;
$function$;

revoke all on function public.submit_contest_answer(uuid, uuid, text)
  from public, anon;
grant execute on function public.submit_contest_answer(uuid, uuid, text)
  to authenticated;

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
  v_progression_enabled boolean;
  v_images jsonb;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if coalesce(array_length(p_image_paths, 1), 0) > 10 then
    raise exception 'TOO_MANY_IMAGES' using errcode = '22023';
  end if;

  select question.submission_type,
         question.require_solution_images,
         question.max_solution_images,
         contest.progression_enabled
  into v_type, v_require_images, v_max_images, v_progression_enabled
  from public.contest_questions as question
  join public.contests as contest on contest.id = question.contest_id
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id
    and contest.status = 'PUBLISHED'
    and (contest.starts_at is null or contest.starts_at <= now())
    and (contest.ends_at is null or contest.ends_at > now());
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
    select 1
    from unnest(coalesce(p_image_paths, array[]::text[])) as submitted(path)
    where submitted.path not like p_contest_id::text || '/' || v_user_id::text
      || '/' || p_question_id::text || '/%'
  ) then
    raise exception 'INVALID_SOLUTION_IMAGE_PATH' using errcode = '42501';
  end if;
  if exists (
    select 1
    from unnest(coalesce(p_image_paths, array[]::text[])) as submitted(path)
    where not exists (
      select 1 from storage.objects as stored
      where stored.bucket_id = 'contest-solutions'
        and stored.name = submitted.path
    )
  ) then
    raise exception 'SOLUTION_IMAGE_NOT_FOUND' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id
    and attempt.user_id = v_user_id
    and attempt.status = 'in_progress'
  for update;
  if not found then
    -- Allow submissions without pre-joining the contest: create an
    -- in_progress attempt on first answer so any signed-in user can submit.
    insert into public.contest_attempts (user_id, contest_id, status)
    values (v_user_id, p_contest_id, 'in_progress')
    returning id into v_attempt_id;
  end if;

  v_images := to_jsonb(coalesce(p_image_paths, array[]::text[]));
  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded,
    status, solution_images, submitted_at
  )
  values (
    v_attempt_id,
    p_question_id,
    nullif(trim(coalesce(p_answer, '')), ''),
    false,
    0,
    0,
    'submitted',
    v_images,
    now()
  )
  returning id into v_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images,
    status, is_correct, points
  )
  select submission.id,
         submission.attempt_id,
         submission.question_id,
         submission.answer,
         submission.solution_images,
         submission.status,
         submission.is_correct,
         submission.points
  from public.contest_submissions as submission
  where submission.id = v_submission_id;

  return jsonb_build_object(
    'status', 'submitted',
    'questionId', p_question_id,
    'attemptId', v_attempt_id,
    'points', 0,
    'isCorrect', false,
    'submissionId', v_submission_id
  );
end;
$function$;

revoke all on function public.submit_contest_solution(uuid, uuid, text, text[])
  from public, anon;
grant execute on function public.submit_contest_solution(uuid, uuid, text, text[])
  to authenticated;
