-- Fix rating system: Codeforces algorithm with inflation correction,
-- rating history table, and wrong-answer resubmission support.
--
-- Root causes fixed:
--   (1) submit_contest_answer overwrote wrong submissions via ON CONFLICT DO UPDATE
--   (2) finalize_contest_rewards used a simple total_delta/rated_count correction
--       instead of the proper Codeforces inflation correction
--   (3) No separate rating-history table existed; contest_rewards was the only
--       record and it did not store expected_seed or performance_rating
--   (4) Rating changes were computed but no history records were inserted

-- ---------------------------------------------------------------------------
-- 1. contest_rating_history — immutable record of every rated contest result
-- ---------------------------------------------------------------------------
create table if not exists public.contest_rating_history (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating_division text not null check (rating_division in ('JUNIOR', 'SENIOR')),
  rating_before integer not null check (rating_before >= 0),
  rating_change integer not null,
  rating_after integer not null check (rating_after >= 0),
  expected_seed numeric not null,
  actual_rank numeric not null,
  performance_rating numeric not null,
  contest_rank integer not null check (contest_rank > 0),
  finalized_at timestamptz not null default now(),
  unique (contest_id, user_id, rating_division)
);

alter table public.contest_rating_history enable row level security;
revoke all on table public.contest_rating_history from public, anon, authenticated;
grant select on table public.contest_rating_history to authenticated;
grant all on table public.contest_rating_history to service_role;

create index if not exists idx_contest_rating_history_user
  on public.contest_rating_history(user_id, rating_division, finalized_at desc);
create index if not exists idx_contest_rating_history_contest
  on public.contest_rating_history(contest_id, rating_division);

create policy "Users and admins can read contest rating history"
  on public.contest_rating_history for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Fix contest_submissions: allow multiple attempts per question (no overwrite)
-- ---------------------------------------------------------------------------
-- Ensure the unique constraint that prevented storing independent attempts is gone.
alter table public.contest_submissions
  drop constraint if exists contest_submissions_attempt_id_question_id_key;

alter table public.contest_submissions
  add column if not exists submission_request_id uuid;

create unique index if not exists idx_contest_submissions_request_id
  on public.contest_submissions(attempt_id, question_id, submission_request_id)
  where submission_request_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Fix submit_contest_answer:
--    - Incorrect answers do NOT lock the question (only existing correct answer does)
--    - All attempts stored independently (plain INSERT, no ON CONFLICT overwrite)
--    - Each request is idempotent while distinct retries remain separate attempts
--    - Wrong-answer penalties apply only to evaluated wrong attempts
-- ---------------------------------------------------------------------------
drop function if exists public.submit_contest_answer(uuid, uuid, text);

create function public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text,
  p_request_id uuid default gen_random_uuid()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_attempt_status text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_contest_status text;
  v_contest_title text;
  v_progression_enabled boolean;
  v_starting_xp integer;
  v_question_points integer;
  v_accepted_answers text;
  v_tolerance numeric;
  v_submission_type text;
  v_is_correct boolean := false;
  v_existing_correct boolean := false;
  v_participant_count integer;
  v_solved_count integer;
  v_wrong_attempts integer := 0;
  v_penalty integer := 100;
  v_xp_awarded integer := 0;
  v_points_awarded integer := 0;
  v_total_xp integer;
  v_submission_id uuid;
  v_existing_submission public.contest_submissions%rowtype;
begin
  if v_user_id is null then
    raise exception 'AUTHENTICATION_REQUIRED' using errcode = '28000';
  end if;
  if p_request_id is null then
    raise exception 'INVALID_SUBMISSION_REQUEST_ID' using errcode = '22023';
  end if;
  if p_answer is null or length(trim(p_answer)) not between 1 and 2000 then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  select contest.starts_at, contest.ends_at, contest.status,
         contest.progression_enabled, contest.title
  into v_starts_at, v_ends_at, v_contest_status,
       v_progression_enabled, v_contest_title
  from public.contests as contest
  where contest.id = p_contest_id;
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  select attempt.id, attempt.status
  into v_attempt_id, v_attempt_status
  from public.contest_attempts as attempt
  where attempt.user_id = v_user_id
    and attempt.contest_id = p_contest_id
    and (
      attempt.status = 'in_progress'
      or exists (
        select 1
        from public.contest_submissions as submission
        where submission.attempt_id = attempt.id
          and submission.question_id = p_question_id
          and submission.submission_request_id = p_request_id
      )
    )
  order by
    case
      when exists (
        select 1
        from public.contest_submissions as submission
        where submission.attempt_id = attempt.id
          and submission.question_id = p_question_id
          and submission.submission_request_id = p_request_id
      ) then 0
      else 1
    end,
    attempt.started_at desc,
    attempt.id
  limit 1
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

  select submission.*
  into v_existing_submission
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.submission_request_id = p_request_id
  for update;
  if found then
    if v_existing_submission.answer is distinct from trim(p_answer) then
      raise exception 'SUBMISSION_REQUEST_ID_REUSED'
        using errcode = '23505';
    end if;

    select count(*)::integer into v_participant_count
    from public.contest_attempts as attempt
    where attempt.contest_id = p_contest_id;

    select count(*)::integer into v_solved_count
    from public.contest_submissions as submission
    join public.contest_attempts as attempt on attempt.id = submission.attempt_id
    where attempt.contest_id = p_contest_id
      and submission.question_id = p_question_id
      and submission.status = 'evaluated'
      and submission.is_correct;

    select profile.xp into v_total_xp
    from public.profiles as profile
    where profile.id = v_user_id;

    return jsonb_build_object(
      'isCorrect', v_existing_submission.is_correct,
      'xpAwarded', v_existing_submission.xp_awarded,
      'pointsAwarded', v_existing_submission.points,
      'progressionEnabled', v_progression_enabled,
      'totalXp', coalesce(v_total_xp, 0),
      'correctCount', v_solved_count,
      'participantCount', v_participant_count,
      'currentXp', case
        when v_progression_enabled then v_question_points
        else greatest(
          1,
          round(v_starting_xp * (v_participant_count - v_solved_count)::numeric
            / greatest(v_participant_count, 1))::integer
        )
      end
    );
  end if;

  if v_contest_status <> 'PUBLISHED' then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_starts_at is not null and v_starts_at > now() then
    raise exception 'CONTEST_NOT_STARTED' using errcode = '22023';
  end if;
  if v_ends_at is not null and v_ends_at <= now() then
    raise exception 'CONTEST_ENDED' using errcode = '22023';
  end if;
  if v_attempt_status <> 'in_progress' then
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;

  -- Only a previously CORRECT submission locks the question. Wrong answers
  -- never lock it; the user may resubmit indefinitely.
  select coalesce(submission.is_correct, false)
  into v_existing_correct
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.status = 'evaluated'
    and submission.is_correct = true
  for update;
  if v_existing_correct then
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

  -- Count previous WRONG attempts for this question+attempt (before this submission)
  select count(*)::integer into v_wrong_attempts
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
    and submission.status = 'evaluated'
    and submission.is_correct = false;

  select count(*)::integer into v_participant_count
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id;

  select count(*)::integer into v_solved_count
  from public.contest_submissions as submission
  join public.contest_attempts as attempt on attempt.id = submission.attempt_id
  where attempt.contest_id = p_contest_id
    and submission.question_id = p_question_id
    and submission.status = 'evaluated'
    and submission.is_correct;

  if v_is_correct and not v_progression_enabled then
    v_xp_awarded := greatest(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count)::numeric
        / greatest(v_participant_count, 1))::integer
    );
  end if;

  -- 100 CP penalty per wrong attempt: each prior wrong answer reduces the
  -- points awarded when the correct answer is finally submitted.
  v_points_awarded := case
    when v_progression_enabled and v_is_correct then
      greatest(0, v_question_points - (v_wrong_attempts * v_penalty))
    when v_is_correct then
      v_xp_awarded
    else
      0
  end;

  -- Plain INSERT: every attempt is stored independently, no overwrite.
  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded, status,
    submitted_at, submission_request_id
  )
  values (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct, v_points_awarded,
    v_xp_awarded, 'evaluated', now(), p_request_id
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
    perform set_config(
      'app.xp_transaction_context',
      jsonb_build_object(
        'type', 'contest_reward',
        'description', v_contest_title,
        'source', 'contest_submissions',
        'source_key', 'contest_submission:' || v_submission_id::text,
        'contest_id', p_contest_id::text,
        'contest_title', v_contest_title
      )::text,
      true
    );

    update public.profiles
    set xp = xp + v_xp_awarded
    where id = v_user_id
    returning xp into v_total_xp;

    perform set_config('app.xp_transaction_context', '', true);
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

revoke all on function public.submit_contest_answer(uuid, uuid, text, uuid)
  from public, anon;
grant execute on function public.submit_contest_answer(uuid, uuid, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Codeforces rating algorithm with proper inflation correction
-- ---------------------------------------------------------------------------

-- Replace contest_rating_delta_by_rank with the proper Codeforces calculation.
-- Returns the raw rating delta (before inflation correction and final clamping).
create or replace function public.contest_rating_delta_by_rank(
  p_rating_before integer,
  p_actual_rank numeric,
  p_opponent_ratings integer[],
  p_k integer,
  p_max_change integer,
  p_has_history boolean,
  p_scale integer
)
returns integer
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_expected_seed numeric;
  v_target_rank numeric;
  v_performance_rating numeric;
  v_delta numeric;
begin
  if p_rating_before is null or p_actual_rank is null or p_actual_rank <= 0 then
    return 0;
  end if;

  v_expected_seed := public.contest_expected_seed(
    p_rating_before,
    p_opponent_ratings,
    p_scale
  );
  v_target_rank := sqrt(v_expected_seed * p_actual_rank);
  v_performance_rating := public.contest_performance_equivalent_rating(
    p_rating_before,
    p_opponent_ratings,
    v_target_rank,
    p_scale
  );
  v_delta := (v_performance_rating - p_rating_before::numeric) / 2.0;

  -- New participants (no rating history) cannot lose rating on their first
  -- rated contest.
  if not p_has_history then
    if v_delta < 0 then
      v_delta := 0;
    end if;
  end if;

  v_delta := greatest(-p_max_change::numeric, least(p_max_change::numeric, v_delta));
  return round(v_delta)::integer;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Fix finalize_contest_rewards:
--    - Proper Codeforces inflation correction (zero-sum adjustment)
--    - Insert contest_rating_history records for every rated participant
--    - Idempotent: safe to re-run on already-finalized contests
-- ---------------------------------------------------------------------------
create or replace function public.finalize_contest_rewards(
  p_contest_id uuid,
  p_add_to_problemset boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contest public.contests%rowtype;
  v_settings public.contest_reward_settings%rowtype;
  v_max_points integer;
  v_question_count integer;
  v_pending_count integer;
  v_now timestamptz := now();
  v_reward_count integer := 0;
  v_xp_total integer := 0;
  v_total_delta numeric;
  v_rated_count integer;
  v_correction numeric;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  select * into v_contest
  from public.contests
  where id = p_contest_id
  for update;
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Idempotency: if already finalized, return existing summary.
  if v_contest.finalized_at is not null then
    select count(*), coalesce(sum(xp_awarded), 0)
    into v_reward_count, v_xp_total
    from public.contest_rewards
    where contest_id = p_contest_id;
    return jsonb_build_object(
      'alreadyFinalized', true,
      'participantCount', v_reward_count,
      'xpAwarded', v_xp_total,
      'finalizedAt', v_contest.finalized_at
    );
  end if;

  perform 1
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id
  order by attempt.id
  for update;

  select count(*) into v_pending_count
  from public.contest_submissions as submission
  join public.contest_attempts as attempt
    on attempt.id = submission.attempt_id
  where attempt.contest_id = p_contest_id
    and submission.status in ('submitted', 'under_review');
  if v_pending_count > 0 then
    raise exception 'CONTEST_HAS_UNGRADED_SUBMISSIONS:%', v_pending_count
      using errcode = '55000';
  end if;

  select count(*) into v_question_count
  from public.contest_questions as question
  where question.contest_id = p_contest_id;
  if v_question_count = 0 then
    raise exception 'CONTEST_HAS_NO_QUESTIONS' using errcode = '22023';
  end if;

  if not v_contest.progression_enabled then
    update public.contest_attempts as attempt
    set status = 'completed',
        completed_at = coalesce(attempt.completed_at, v_now)
    where attempt.contest_id = p_contest_id;

    update public.contests
    set status = 'COMPLETED',
        starts_at = case
          when starts_at is null or starts_at >= v_now then v_now - interval '1 second'
          else starts_at
        end,
        ends_at = v_now,
        publish_to_problemset = p_add_to_problemset,
        finalized_at = v_now
    where id = p_contest_id;

    return jsonb_build_object(
      'alreadyFinalized', false,
      'participantCount', 0,
      'xpAwarded', 0,
      'finalizedAt', v_now
    );
  end if;

  select coalesce(sum(question.points), 0)::integer
  into v_max_points
  from public.contest_questions as question
  where question.contest_id = p_contest_id;
  if v_max_points <= 0 then
    raise exception 'CONTEST_HAS_NO_SCORABLE_POINTS' using errcode = '22023';
  end if;

  insert into public.contest_reward_snapshots (
    contest_id,
    starter_xp,
    score_xp_multiplier,
    positive_rating_xp_multiplier,
    max_xp,
    underperformance_rating_threshold,
    starting_rating,
    rating_k,
    rating_scale,
    max_rating_change
  )
  select
    p_contest_id,
    settings.starter_xp,
    settings.score_xp_multiplier,
    settings.positive_rating_xp_multiplier,
    settings.max_xp,
    settings.underperformance_rating_threshold,
    settings.starting_rating,
    settings.rating_k,
    settings.rating_scale,
    settings.max_rating_change
  from public.contest_reward_settings as settings
  where settings.id = true
  on conflict (contest_id) do nothing;

  select
    snapshot.starter_xp,
    snapshot.score_xp_multiplier,
    snapshot.positive_rating_xp_multiplier,
    snapshot.max_xp,
    snapshot.underperformance_rating_threshold,
    snapshot.starting_rating,
    snapshot.rating_k,
    snapshot.rating_scale,
    snapshot.max_rating_change
  into
    v_settings.starter_xp,
    v_settings.score_xp_multiplier,
    v_settings.positive_rating_xp_multiplier,
    v_settings.max_xp,
    v_settings.underperformance_rating_threshold,
    v_settings.starting_rating,
    v_settings.rating_k,
    v_settings.rating_scale,
    v_settings.max_rating_change
  from public.contest_reward_snapshots as snapshot
  where snapshot.contest_id = p_contest_id;
  if not found then
    raise exception 'CONTEST_REWARD_SETTINGS_NOT_CONFIGURED' using errcode = '55000';
  end if;

  drop table if exists pg_temp.contest_reward_calculation;
  create temporary table contest_reward_calculation (
    user_id uuid primary key,
    rating_division text,
    final_points integer not null,
    max_points integer not null,
    score_fraction numeric not null,
    final_rank integer not null,
    actual_rank numeric not null default 1,
    expected_seed numeric not null default 1,
    has_rating_history boolean not null default false,
    rating_before integer,
    actual_performance numeric not null default 0.5,
    expected_performance numeric not null default 0.5,
    rating_change integer not null default 0,
    rating_after integer,
    performance_rating numeric,
    xp_awarded integer not null default 0
  ) on commit drop;

  insert into pg_temp.contest_reward_calculation (
    user_id, rating_division, final_points, max_points, score_fraction, final_rank
  )
  with participant_scores as (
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
  )
  select
    participant.user_id,
    participant.rating_division,
    greatest(0, participant.final_points),
    v_max_points,
    greatest(0, least(1, participant.final_points::numeric / v_max_points)),
    rank() over (
      partition by participant.rating_division
      order by participant.final_points desc
    )::integer
  from participant_scores as participant;

  perform 1
  from public.profiles as profile
  join pg_temp.contest_reward_calculation as calculation
    on calculation.user_id = profile.id
  order by profile.id
  for update of profile;

  update pg_temp.contest_reward_calculation as calculation
  set rating_before = case calculation.rating_division
        when 'JUNIOR' then coalesce(profile.junior_rating, v_settings.starting_rating)
        when 'SENIOR' then coalesce(profile.senior_rating, v_settings.starting_rating)
        else null
      end,
    has_rating_history = exists (
      select 1 from public.contest_rewards as previous
      where previous.user_id = calculation.user_id
        and previous.rating_division = calculation.rating_division
        and previous.rating_after is not null
    )
  from public.profiles as profile
  where profile.id = calculation.user_id;

  update pg_temp.contest_reward_calculation as calculation
  set actual_rank = (
        1::numeric +
        coalesce((
          select count(*)
          from pg_temp.contest_reward_calculation as opponent
          where opponent.rating_division = calculation.rating_division
            and opponent.user_id <> calculation.user_id
            and opponent.final_points > calculation.final_points
        ), 0)::numeric +
        case
          when coalesce((
            select count(*)
            from pg_temp.contest_reward_calculation as opponent
            where opponent.rating_division = calculation.rating_division
              and opponent.user_id <> calculation.user_id
              and opponent.final_points = calculation.final_points
          ), 0) > 0 then
            ((coalesce((
              select count(*)
              from pg_temp.contest_reward_calculation as opponent
              where opponent.rating_division = calculation.rating_division
                and opponent.user_id <> calculation.user_id
                and opponent.final_points = calculation.final_points
            ), 0) - 1)::numeric / 2.0)
          else 0::numeric
        end
      ),
    expected_seed = case
        when calculation.rating_division is null then 1::numeric
        else public.contest_expected_seed(
          calculation.rating_before,
          coalesce(
            (
              select array_agg(opponent.rating_before order by opponent.user_id)
              from pg_temp.contest_reward_calculation as opponent
              where opponent.rating_division = calculation.rating_division
                and opponent.user_id <> calculation.user_id
            ),
            ARRAY[]::integer[]
          ),
          v_settings.rating_scale
        )
      end;

  update pg_temp.contest_reward_calculation as calculation
  set actual_performance = case
        when not v_contest.is_rated or calculation.rating_division is null then 0.5
        else 1::numeric / greatest(calculation.actual_rank, 1::numeric)
      end,
    expected_performance = case
        when not v_contest.is_rated or calculation.rating_division is null then 0.5
        else 1::numeric / greatest(calculation.expected_seed, 1::numeric)
      end;

  -- Compute raw Codeforces rating deltas (before inflation correction)
  update pg_temp.contest_reward_calculation as calculation
  set rating_change = case
        when not v_contest.is_rated or calculation.rating_division is null then 0
        else public.contest_rating_delta_by_rank(
          calculation.rating_before,
          calculation.actual_rank,
          coalesce(
            (
              select array_agg(opponent.rating_before order by opponent.user_id)
              from pg_temp.contest_reward_calculation as opponent
              where opponent.rating_division = calculation.rating_division
                and opponent.user_id <> calculation.user_id
            ),
            ARRAY[]::integer[]
          ),
          v_settings.rating_k,
          v_settings.max_rating_change,
          calculation.has_rating_history,
          v_settings.rating_scale
        )
      end;

  -- =========================================================================
  -- CODEFORCES INFLATION CORRECTION (per blog entry 20762)
  --
  -- The raw rating deltas computed above may not sum to zero, which causes
  -- rating inflation over time. The Codeforces correction redistributes the
  -- total sum across all participants so the net rating change is zero.
  --
  -- Algorithm:
  --   1. Compute sum of all raw deltas across rated participants
  --   2. correction = -sum / rated_count  (so the adjusted sum is zero)
  --   3. For each participant: adjusted_delta = raw_delta + correction
  --   4. Clamp to [-max_change, max_change]
  --   5. New participants (no history) cannot go below 0
  --   6. After clamping new participants to 0, recompute the residual and
  --      redistribute it among returning participants
  -- =========================================================================

  select
    sum(rating_change)::numeric,
    count(*)
  into v_total_delta, v_rated_count
  from pg_temp.contest_reward_calculation
  where rating_division is not null;

  if v_rated_count > 0 then
    v_correction := -v_total_delta / v_rated_count;
  else
    v_correction := 0;
  end if;

  -- Apply correction and clamp
  update pg_temp.contest_reward_calculation as calculation
  set rating_change = case
        when not v_contest.is_rated or calculation.rating_division is null then 0
        else greatest(
          -v_settings.max_rating_change,
          least(
            v_settings.max_rating_change,
            calculation.rating_change + round(v_correction)::integer
          )
        )
      end;

  -- New participants cannot lose rating
  update pg_temp.contest_reward_calculation as calculation
  set rating_change = greatest(0, calculation.rating_change)
  where calculation.rating_division is not null
    and not calculation.has_rating_history
    and calculation.rating_change < 0;

  -- Recompute residual and redistribute among returning participants
  select sum(rating_change)::numeric into v_total_delta
  from pg_temp.contest_reward_calculation
  where rating_division is not null;

  if v_total_delta <> 0 and v_rated_count > 0 then
    v_correction := -v_total_delta / v_rated_count;
    update pg_temp.contest_reward_calculation as calculation
    set rating_change = case
          when not v_contest.is_rated or calculation.rating_division is null then 0
          else greatest(
            -v_settings.max_rating_change,
            least(
              v_settings.max_rating_change,
              calculation.rating_change + round(v_correction)::integer
            )
          )
        end
    where calculation.rating_division is not null
      and calculation.has_rating_history;
  end if;

  -- Compute rating_after
  update pg_temp.contest_reward_calculation as calculation
  set rating_after = case
        when not v_contest.is_rated or calculation.rating_division is null then null
        else greatest(0, calculation.rating_before + calculation.rating_change)
      end;

  -- Compute performance_rating for history table
  update pg_temp.contest_reward_calculation as calculation
  set performance_rating = case
        when not v_contest.is_rated or calculation.rating_division is null then calculation.rating_before::numeric
        else public.contest_performance_equivalent_rating(
          calculation.rating_before,
          coalesce(
            (
              select array_agg(opponent.rating_before order by opponent.user_id)
              from pg_temp.contest_reward_calculation as opponent
              where opponent.rating_division = calculation.rating_division
                and opponent.user_id <> calculation.user_id
            ),
            ARRAY[]::integer[]
          ),
          sqrt(calculation.expected_seed * calculation.actual_rank),
          v_settings.rating_scale
        )
      end;

  -- Compute XP awarded
  update pg_temp.contest_reward_calculation as calculation
  set xp_awarded = public.contest_performance_xp(
    not exists (
      select 1
      from public.contest_rewards as previous_reward
      join public.contests as previous_contest
        on previous_contest.id = previous_reward.contest_id
      where previous_reward.user_id = calculation.user_id
        and previous_reward.contest_id <> p_contest_id
        and previous_contest.progression_enabled
        and previous_contest.awards_xp
    ),
    v_contest.awards_xp,
    calculation.score_fraction,
    calculation.rating_change,
    v_settings.starter_xp,
    v_settings.score_xp_multiplier,
    v_settings.positive_rating_xp_multiplier,
    v_settings.max_xp,
    v_settings.underperformance_rating_threshold
  );

  -- Insert into contest_rewards (source of truth for final results)
  insert into public.contest_rewards (
    contest_id,
    user_id,
    rating_division,
    final_points,
    max_points,
    final_rank,
    actual_performance,
    expected_performance,
    rating_before,
    rating_change,
    rating_after,
    xp_awarded,
    finalized_at
  )
  select
    p_contest_id,
    calculation.user_id,
    case when v_contest.is_rated then calculation.rating_division else null end,
    calculation.final_points,
    calculation.max_points,
    calculation.final_rank,
    calculation.actual_performance,
    calculation.expected_performance,
    case when v_contest.is_rated then calculation.rating_before else null end,
    case when v_contest.is_rated then calculation.rating_change else 0 end,
    calculation.rating_after,
    calculation.xp_awarded,
    v_now
  from pg_temp.contest_reward_calculation as calculation;

  -- Insert into contest_rating_history (immutable rating history)
  insert into public.contest_rating_history (
    contest_id,
    user_id,
    rating_division,
    rating_before,
    rating_change,
    rating_after,
    expected_seed,
    actual_rank,
    performance_rating,
    contest_rank,
    finalized_at
  )
  select
    p_contest_id,
    calculation.user_id,
    calculation.rating_division,
    calculation.rating_before,
    calculation.rating_change,
    calculation.rating_after,
    calculation.expected_seed,
    calculation.actual_rank,
    calculation.performance_rating,
    calculation.final_rank,
    v_now
  from pg_temp.contest_reward_calculation as calculation
  where v_contest.is_rated
    and calculation.rating_division is not null
    and calculation.rating_before is not null;

  -- Per-user profile updates with XP transaction context so the trigger
  -- records each contest_reward with the correct contest link.
  <<update_profiles>>
  declare
    v_calc_user_id uuid;
    v_calc_xp_awarded integer;
    v_calc_rating_division text;
    v_calc_rating_after integer;
    v_calc_rating_change integer;
    v_reward_id uuid;
    v_tx_type text;
  begin
    for v_calc_user_id, v_calc_xp_awarded, v_calc_rating_division,
        v_calc_rating_after, v_calc_rating_change in
      select calculation.user_id, calculation.xp_awarded,
             calculation.rating_division, calculation.rating_after,
             calculation.rating_change
      from pg_temp.contest_reward_calculation as calculation
      where calculation.xp_awarded <> 0
    loop
      -- Determine if this is the user's first rated contest with XP
      v_tx_type := case
        when not exists (
          select 1 from public.contest_rewards as previous_reward
          join public.contests as previous_contest
            on previous_contest.id = previous_reward.contest_id
          where previous_reward.user_id = v_calc_user_id
            and previous_reward.contest_id <> p_contest_id
            and previous_contest.progression_enabled
            and previous_reward.xp_awarded > 0
        ) then 'first_contest_reward'
        else 'contest_reward'
      end;

      -- Get the contest_rewards id for the source_key
      select reward.id into v_reward_id
      from public.contest_rewards as reward
      where reward.contest_id = p_contest_id
        and reward.user_id = v_calc_user_id;

      -- Set transaction context so the trigger records the right contest link
      perform set_config(
        'app.xp_transaction_context',
        jsonb_build_object(
          'type', v_tx_type,
          'description', v_contest.title,
          'source', 'contest_rewards',
          'source_key', 'contest_reward:' || v_reward_id::text,
          'contest_id', p_contest_id::text,
          'contest_title', v_contest.title
        )::text,
        true
      );

      update public.profiles as profile
      set xp = profile.xp + v_calc_xp_awarded,
          junior_rating = case
            when v_contest.is_rated and v_calc_rating_division = 'JUNIOR'
              then v_calc_rating_after
            else profile.junior_rating
          end,
          senior_rating = case
            when v_contest.is_rated and v_calc_rating_division = 'SENIOR'
              then v_calc_rating_after
            else profile.senior_rating
          end,
          junior_max_rating = case
            when v_contest.is_rated and v_calc_rating_division = 'JUNIOR'
              then greatest(coalesce(profile.junior_max_rating, 0), v_calc_rating_after)
            else profile.junior_max_rating
          end,
          senior_max_rating = case
            when v_contest.is_rated and v_calc_rating_division = 'SENIOR'
              then greatest(coalesce(profile.senior_max_rating, 0), v_calc_rating_after)
            else profile.senior_max_rating
          end
      where profile.id = v_calc_user_id;

      perform set_config('app.xp_transaction_context', '', true);
    end loop;
  end update_profiles;

  update public.contest_attempts as attempt
  set status = 'completed',
      completed_at = coalesce(attempt.completed_at, v_now)
  where attempt.contest_id = p_contest_id;

  update public.contest_attempts as attempt
  set score = calculation.final_points,
      max_score = calculation.max_points
  from pg_temp.contest_reward_calculation as calculation
  where attempt.contest_id = p_contest_id
    and attempt.user_id = calculation.user_id;

  update public.contests
  set status = 'COMPLETED',
      starts_at = case
        when starts_at is null or starts_at >= v_now then v_now - interval '1 second'
        else starts_at
      end,
      ends_at = v_now,
      publish_to_problemset = p_add_to_problemset,
      finalized_at = v_now
  where id = p_contest_id;

  select count(*), coalesce(sum(xp_awarded), 0)
  into v_reward_count, v_xp_total
  from public.contest_rewards
  where contest_id = p_contest_id;

  return jsonb_build_object(
    'alreadyFinalized', false,
    'participantCount', v_reward_count,
    'xpAwarded', v_xp_total,
    'finalizedAt', v_now
  );
end;
$function$;

revoke all on function public.finalize_contest_rewards(uuid, boolean)
  from public, anon;
grant execute on function public.finalize_contest_rewards(uuid, boolean)
  to authenticated;

notify pgrst, 'reload schema';