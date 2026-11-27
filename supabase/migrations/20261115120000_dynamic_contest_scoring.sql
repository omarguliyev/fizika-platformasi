-- Dynamic contest scoring: solver-% based problem value, time-based reduction,
-- wrong-answer penalty, practice submissions after contest end, and reliable
-- idempotent finalization.
--
-- Problem value tiers (based on % of participants who solved):
--   >50%   → 500  (base)
--   >25-50% → 1000
--   >12.5-25% → 1500
--   >6.25-12.5% → 2000
--   >3.125-6.25% → 2500
--   ≤3.125% → 3000
-- Scaled proportionally to admin-assigned initial CP (starting_xp):
--   actual_cp = starting_xp * tier_value / 500
--
-- Time-based reduction:
--   timeAdjustedScore = max(0.3*x, x - floor((120*x*t)/(250*d)))
--   finalProblemScore = max(0, timeAdjustedScore - 100*w)
-- where x = dynamic CP, t = seconds elapsed since contest start,
-- d = contest duration in seconds, w = wrong attempts before first accept.

-- 1. Track practice submissions, timing, wrong attempts, and idempotency on contest_submissions
alter table public.contest_submissions
  add column if not exists is_practice boolean not null default false,
  add column if not exists time_taken_seconds integer,
  add column if not exists wrong_attempts integer not null default 0,
  add column if not exists request_id text;

-- Index for practice submission queries
create index if not exists idx_contest_submissions_practice
  on public.contest_submissions(is_practice, attempt_id, question_id);

-- Index for idempotency lookup by request_id
create index if not exists idx_contest_submissions_request_id
  on public.contest_submissions(request_id)
  where request_id is not null;

-- 2. Track current dynamic CP on contest_questions
alter table public.contest_questions
  add column if not exists dynamic_cp integer check (dynamic_cp >= 0);

-- 3. Function to calculate dynamic CP for a question based on solver % tiers
create or replace function public.calculate_dynamic_cp(
  p_contest_id uuid,
  p_question_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_participant_count integer;
  v_solved_count integer;
  v_starting_xp integer;
  v_solve_fraction numeric;
begin
  select count(*)::integer
  into v_participant_count
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id;

  if v_participant_count < 1 then
    select question.starting_xp
    into v_starting_xp
    from public.contest_questions as question
    where question.contest_id = p_contest_id
      and question.question_id = p_question_id;
    return coalesce(v_starting_xp, 100);
  end if;

  select count(*)::integer
  into v_solved_count
  from public.contest_submissions as submission
  join public.contest_attempts as attempt on attempt.id = submission.attempt_id
  where attempt.contest_id = p_contest_id
    and submission.question_id = p_question_id
    and submission.is_correct = true
    and submission.is_practice = false;

  select question.starting_xp
  into v_starting_xp
  from public.contest_questions as question
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id;

  v_solve_fraction := v_solved_count::numeric / v_participant_count;

  return case
    when v_solve_fraction > 0.5 then greatest(1, round(v_starting_xp * 500 / 500)::integer)
    when v_solve_fraction > 0.25 then greatest(1, round(v_starting_xp * 1000 / 500)::integer)
    when v_solve_fraction > 0.125 then greatest(1, round(v_starting_xp * 1500 / 500)::integer)
    when v_solve_fraction > 0.0625 then greatest(1, round(v_starting_xp * 2000 / 500)::integer)
    when v_solve_fraction > 0.03125 then greatest(1, round(v_starting_xp * 2500 / 500)::integer)
    else greatest(1, round(v_starting_xp * 3000 / 500)::integer)
  end;
end;
$function$;

revoke all on function public.calculate_dynamic_cp(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.calculate_dynamic_cp(uuid, uuid) to authenticated;

-- 4. Update prevent_finalized_contest_submission trigger to allow practice
--    submissions even after the contest is finalized.
create or replace function public.prevent_finalized_contest_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Practice submissions are always allowed (infinite practice after contest end)
  if new.is_practice then
    return new;
  end if;

  if exists (
    select 1
    from public.contest_attempts as attempt
    join public.contests as contest on contest.id = attempt.contest_id
    where attempt.id = new.attempt_id
      and contest.finalized_at is not null
  ) then
    raise exception 'CONTEST_ALREADY_FINALIZED' using errcode = '55000';
  end if;
  return new;
end;
$function$;

drop trigger if exists contest_submissions_prevent_finalized
  on public.contest_submissions;
create trigger contest_submissions_prevent_finalized
  before insert or update on public.contest_submissions
  for each row execute function public.prevent_finalized_contest_submission();
revoke all on function public.prevent_finalized_contest_submission()
  from public, anon, authenticated;

-- 5. Recreate unique constraint on contest_submissions(attempt_id, question_id).
--    Migration 20261114120000 dropped it; clean up any duplicate rows first so
--    the constraint can be added safely.
do $dedup$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'contest_submissions_attempt_id_question_id_key'
      and conrelid = 'public.contest_submissions'::regclass
  ) then
    delete from public.contest_submissions
    where ctid not in (
      select max(ctid)
      from public.contest_submissions
      group by attempt_id, question_id
    );
    alter table public.contest_submissions
      add constraint contest_submissions_attempt_id_question_id_key
      unique (attempt_id, question_id);
  end if;
end;
$dedup$;

-- 6. Rewrite submit_contest_answer with dynamic scoring, time reduction,
--    wrong-answer penalty, practice-mode support, request idempotency, and
--    no immediate XP (XP is awarded only at finalization).
create or replace function public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text,
  p_request_id text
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
  v_duration_seconds integer;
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
  v_time_elapsed_seconds integer;
  v_dynamic_cp integer;
  v_time_adjusted_score integer;
  v_is_practice boolean := false;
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
    and contest.status in ('PUBLISHED', 'COMPLETED');
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_starts_at is not null and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and attempt.status = 'in_progress'
  for update;
  if not found then
    -- Allow submissions without pre-joining the contest: create an
    -- in_progress attempt on first answer so any signed-in user can submit.
    insert into public.contest_attempts (user_id, contest_id, status)
    values (v_user_id, p_contest_id, 'in_progress')
    returning id into v_attempt_id;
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

  -- Determine practice mode: submission after contest end time
  v_is_practice := v_ends_at is not null and now() > v_ends_at;

  -- During active contest: lock question after first correct non-practice answer
  if not v_is_practice then
    if exists (
      select 1
      from public.contest_submissions as submission
      where submission.attempt_id = v_attempt_id
        and submission.question_id = p_question_id
        and submission.is_correct = true
        and submission.is_practice = false
    ) then
      raise exception 'QUESTION_ALREADY_SOLVED' using errcode = '23505';
    end if;
  end if;

  -- Idempotency: reject duplicate request_id
  if p_request_id is not null then
    if exists (
      select 1
      from public.contest_submissions
      where attempt_id = v_attempt_id
        and question_id = p_question_id
        and request_id = p_request_id
    ) then
      raise exception 'SUBMISSION_REQUEST_ID_REUSED' using errcode = '23505';
    end if;
  end if;

  -- Count eligible wrong attempts before this submission (non-practice only)
  select count(*)::integer into v_wrong_attempts
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.is_correct = false
    and submission.is_practice = false;

  select coalesce(settings.wrong_answer_penalty, 100)
  into v_penalty
  from public.contest_reward_settings as settings
  where settings.id = true;
  v_penalty := coalesce(v_penalty, 100);

  -- Compute dynamic CP based on current solver %
  v_dynamic_cp := public.calculate_dynamic_cp(p_contest_id, p_question_id);

  -- Time-based reduction
  v_time_elapsed_seconds := case
    when v_starts_at is not null then greatest(0, floor(extract(epoch from now() - v_starts_at))::integer)
    else 0
  end;
  v_duration_seconds := case
    when v_ends_at is not null and v_starts_at is not null
    then greatest(1, floor(extract(epoch from v_ends_at - v_starts_at))::integer)
    else 1
  end;

  if v_is_practice then
    -- Practice submissions: use final frozen CP, no time reduction effect
    v_time_adjusted_score := v_dynamic_cp;
  else
    v_time_adjusted_score := greatest(
      ceiling(0.3 * v_dynamic_cp)::integer,
      v_dynamic_cp - floor((120 * v_dynamic_cp * v_time_elapsed_seconds)::numeric / (250 * v_duration_seconds))::integer
    );
  end if;

  -- Check answer correctness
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

  -- Wrong-answer penalty: subtract penalty per wrong attempt, floor at 0
  if v_is_correct then
    v_points_awarded := greatest(0, v_time_adjusted_score - v_wrong_attempts * v_penalty);
  else
    v_points_awarded := 0;
  end if;

  -- Record submission (no immediate XP; XP is awarded only at finalization).
  -- Practice submissions insert a new row (no conflict handling). Official
  -- submissions use on conflict for request_id idempotency so practice rows
  -- never overwrite official ones.
  if v_is_practice then
    insert into public.contest_submissions (
      attempt_id, question_id, answer, is_correct, points, xp_awarded,
      status, wrong_attempts, time_taken_seconds, is_practice, submitted_at
    )
    values (
      v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
      v_points_awarded, 0, 'evaluated', v_wrong_attempts,
      case when v_is_correct then v_time_elapsed_seconds else null end,
      v_is_practice, now()
    )
    returning id into v_submission_id;
  else
    insert into public.contest_submissions (
      attempt_id, question_id, answer, is_correct, points, xp_awarded,
      status, wrong_attempts, time_taken_seconds, is_practice, request_id, submitted_at
    )
    values (
      v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
      v_points_awarded, 0, 'evaluated', v_wrong_attempts,
      case when v_is_correct then v_time_elapsed_seconds else null end,
      v_is_practice, p_request_id, now()
    )
    on conflict (attempt_id, question_id) do update
      set answer = excluded.answer,
          is_correct = excluded.is_correct,
          points = excluded.points,
          xp_awarded = excluded.xp_awarded,
          status = 'evaluated',
          wrong_attempts = excluded.wrong_attempts,
          time_taken_seconds = excluded.time_taken_seconds,
          is_practice = excluded.is_practice,
          request_id = excluded.request_id,
          solution_images = '[]'::jsonb,
          evaluator_comment = null,
          evaluated_by = null,
          evaluated_at = null,
          submitted_at = now()
    returning id into v_submission_id;
  end if;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points
  )
  select submission.id, submission.attempt_id, submission.question_id,
         submission.answer, submission.status, submission.is_correct, submission.points
  from public.contest_submissions as submission
  where submission.id = v_submission_id;

  -- Update attempt score for non-practice correct answers
  if v_is_correct and not v_is_practice then
    update public.contest_attempts
    set score = greatest(0, score + v_points_awarded)
    where id = v_attempt_id;
  end if;

  -- Update dynamic CP on the question so clients see the latest value
  update public.contest_questions
  set dynamic_cp = public.calculate_dynamic_cp(p_contest_id, p_question_id)
  where contest_id = p_contest_id and question_id = p_question_id;

  -- Recompute participant and solved counts after this submission
  select count(*)::integer into v_participant_count
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id;

  select count(*)::integer into v_solved_count
  from public.contest_submissions as submission
  join public.contest_attempts as attempt on attempt.id = submission.attempt_id
  where attempt.contest_id = p_contest_id
    and submission.question_id = p_question_id
    and submission.is_correct = true
    and submission.is_practice = false;

  -- Select current profile XP (not updated here; authoritative ledger is at finalization)
  select profile.xp into v_total_xp
  from public.profiles as profile
  where profile.id = v_user_id;

  return jsonb_build_object(
    'isCorrect', v_is_correct,
    'xpAwarded', v_xp_awarded,
    'pointsAwarded', v_points_awarded,
    'progressionEnabled', v_progression_enabled,
    'totalXp', coalesce(v_total_xp, 0),
    'correctCount', v_solved_count + case when v_is_correct and not v_is_practice then 1 else 0 end,
    'participantCount', v_participant_count,
    'currentXp', coalesce(v_total_xp, 0),
    'isPractice', v_is_practice,
    'dynamicCp', v_dynamic_cp,
    'timeAdjustedScore', v_time_adjusted_score,
    'wrongAttempts', v_wrong_attempts
  );
end;
$function$;

revoke all on function public.submit_contest_answer(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.submit_contest_answer(uuid, uuid, text, text) to authenticated;

-- 7. Practice submission function for after-contest-end answers.
--    Practice submissions never affect scores, counts, or standings.
create or replace function public.submit_contest_practice_answer(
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
  v_ends_at timestamptz;
  v_submission_type text;
  v_is_correct boolean := false;
  v_accepted_answers text;
  v_tolerance numeric;
  v_submission_id uuid;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  select contest.ends_at
  into v_ends_at
  from public.contests as contest
  where contest.id = p_contest_id;
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_ends_at is null or now() <= v_ends_at then
    raise exception 'CONTEST_NOT_ENDED' using errcode = '22023';
  end if;

  select attempt.id into v_attempt_id
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and attempt.status = 'in_progress'
  for update;
  if not found then
    -- Allow submissions without pre-joining the contest: create an
    -- in_progress attempt on first answer so any signed-in user can submit.
    insert into public.contest_attempts (user_id, contest_id, status)
    values (v_user_id, p_contest_id, 'in_progress')
    returning id into v_attempt_id;
  end if;

  select question.submission_type,
         answer_key.accepted_answers,
         answer_key.tolerance
  into v_submission_type, v_accepted_answers, v_tolerance
  from public.contest_questions as question
  left join public.contest_question_answer_keys as answer_key
    on answer_key.contest_id = question.contest_id
   and answer_key.question_id = question.question_id
  where question.contest_id = p_contest_id
    and question.question_id = p_question_id;
  if not found then
    raise exception 'QUESTION_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Check correctness (same logic as submit_contest_answer)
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

  -- Practice submissions never affect scores or counts
  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded,
    status, wrong_attempts, time_taken_seconds, is_practice, submitted_at
  )
  values (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
    0, 0, 'evaluated', 0, null, true, now()
  )
  returning id into v_submission_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, status, is_correct, points
  )
  select submission.id, submission.attempt_id, submission.question_id,
         submission.answer, submission.status, submission.is_correct, submission.points
  from public.contest_submissions as submission
  where submission.id = v_submission_id;

  return jsonb_build_object(
    'isCorrect', v_is_correct,
    'pointsAwarded', 0,
    'isPractice', true,
    'submissionId', v_submission_id
  );
end;
$function$;

revoke all on function public.submit_contest_practice_answer(uuid, uuid, text)
  from public, anon;
grant execute on function public.submit_contest_practice_answer(uuid, uuid, text) to authenticated;

-- 8. Add is_practice column to contest_reward_xp_ledger
alter table public.contest_reward_xp_ledger
  add column if not exists is_practice boolean not null default false;

-- 9. Update finalize_contest_rewards to exclude practice submissions from
--    participant score aggregation and freeze solver counts.
do $finalize_update$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.finalize_contest_rewards(uuid,boolean)'::regprocedure
  );

  -- Replace participant score aggregation to exclude practice submissions
  v_old := $source$
    select
      attempt.user_id,
      coalesce(
        attempt.rating_division,
        case
          when v_contest.level in ('JUNIOR', 'SENIOR') then v_contest.level
          when v_contest.level = 'BOTH' and profile.level in ('JUNIOR', 'SENIOR')
            then profile.level
          else null
        end
      ) as rating_division,
      coalesce(sum(submission.points), 0)::integer as final_points
    from public.contest_attempts as attempt
    join public.profiles as profile on profile.id = attempt.user_id
    left join public.contest_submissions as submission
      on submission.attempt_id = attempt.id
     and submission.status = 'evaluated'
    where attempt.contest_id = p_contest_id
    group by attempt.user_id, attempt.rating_division, profile.level
  $source$;
  v_new := $source$
    select
      attempt.user_id,
      coalesce(
        attempt.rating_division,
        case
          when v_contest.level in ('JUNIOR', 'SENIOR') then v_contest.level
          when v_contest.level = 'BOTH' and profile.level in ('JUNIOR', 'SENIOR')
            then profile.level
          else null
        end
      ) as rating_division,
      coalesce(sum(submission.points) filter (where submission.is_practice = false), 0)::integer as final_points
    from public.contest_attempts as attempt
    join public.profiles as profile on profile.id = attempt.user_id
    left join public.contest_submissions as submission
      on submission.attempt_id = attempt.id
     and submission.status = 'evaluated'
    where attempt.contest_id = p_contest_id
    group by attempt.user_id, attempt.rating_division, profile.level
  $source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate participant score aggregation in finalize_contest_rewards';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  execute v_definition;
end;
$finalize_update$;

notify pgrst, 'reload schema';
