alter table public.contests
  add column if not exists progression_enabled boolean not null default false,
  add column if not exists is_rated boolean not null default false,
  add column if not exists awards_xp boolean not null default false,
  add column if not exists finalized_at timestamptz;

alter table public.profiles
  add column if not exists junior_rating integer,
  add column if not exists senior_rating integer,
  add column if not exists junior_max_rating integer,
  add column if not exists senior_max_rating integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_junior_rating_nonnegative'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_junior_rating_nonnegative
      check (junior_rating is null or junior_rating >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_senior_rating_nonnegative'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_senior_rating_nonnegative
      check (senior_rating is null or senior_rating >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_junior_max_rating_nonnegative'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_junior_max_rating_nonnegative
      check (junior_max_rating is null or junior_max_rating >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_senior_max_rating_nonnegative'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles add constraint profiles_senior_max_rating_nonnegative
      check (senior_max_rating is null or senior_max_rating >= 0);
  end if;
end;
$$;

create table if not exists public.contest_reward_settings (
  id boolean primary key default true check (id),
  starter_xp integer not null default 100 check (starter_xp >= 0),
  score_xp_multiplier integer not null default 20 check (score_xp_multiplier >= 0),
  positive_rating_xp_multiplier numeric not null default 2
    check (positive_rating_xp_multiplier >= 0),
  max_xp integer not null default 200 check (max_xp >= 0),
  underperformance_rating_threshold integer not null default -24
    check (underperformance_rating_threshold <= 0),
  starting_rating integer not null default 1000 check (starting_rating >= 0),
  rating_k integer not null default 48 check (rating_k between 1 and 200),
  rating_scale integer not null default 400 check (rating_scale between 100 and 1000),
  max_rating_change integer not null default 48
    check (max_rating_change between 1 and 200),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.contest_reward_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.contest_reward_settings enable row level security;
revoke all on table public.contest_reward_settings from public, anon, authenticated;
grant all on table public.contest_reward_settings to service_role;

create table if not exists public.contest_reward_snapshots (
  contest_id uuid primary key references public.contests(id) on delete cascade,
  starter_xp integer not null check (starter_xp >= 0),
  score_xp_multiplier integer not null check (score_xp_multiplier >= 0),
  positive_rating_xp_multiplier numeric not null
    check (positive_rating_xp_multiplier >= 0),
  max_xp integer not null check (max_xp >= 0),
  underperformance_rating_threshold integer not null
    check (underperformance_rating_threshold <= 0),
  starting_rating integer not null check (starting_rating >= 0),
  rating_k integer not null check (rating_k between 1 and 200),
  rating_scale integer not null check (rating_scale between 100 and 1000),
  max_rating_change integer not null check (max_rating_change between 1 and 200),
  captured_at timestamptz not null default now()
);
alter table public.contest_reward_snapshots enable row level security;
revoke all on table public.contest_reward_snapshots
  from public, anon, authenticated, service_role;

alter table public.contest_attempts
  add column if not exists rating_division text
    check (rating_division in ('JUNIOR', 'SENIOR'));

create or replace function public.capture_contest_reward_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contest_level text;
  v_profile_level text;
  v_progression_enabled boolean;
begin
  select contest.level, profile.level, contest.progression_enabled
  into v_contest_level, v_profile_level, v_progression_enabled
  from public.contests as contest
  join public.profiles as profile on profile.id = new.user_id
  where contest.id = new.contest_id;
  if not found then
    raise exception 'PROFILE_OR_CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_progression_enabled then
    new.rating_division := case
      when v_contest_level in ('JUNIOR', 'SENIOR') then v_contest_level
      when v_contest_level = 'BOTH' and v_profile_level in ('JUNIOR', 'SENIOR')
        then v_profile_level
      else null
    end;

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
      new.contest_id,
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
  end if;
  return new;
end;
$function$;

drop trigger if exists contest_attempts_capture_reward_snapshot
  on public.contest_attempts;
create trigger contest_attempts_capture_reward_snapshot
  before insert on public.contest_attempts
  for each row execute function public.capture_contest_reward_snapshot();
revoke all on function public.capture_contest_reward_snapshot()
  from public, anon, authenticated;

create table if not exists public.contest_rewards (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating_division text check (rating_division in ('JUNIOR', 'SENIOR')),
  final_points integer not null check (final_points >= 0),
  max_points integer not null check (max_points > 0),
  final_rank integer not null check (final_rank > 0),
  actual_performance numeric not null check (actual_performance between 0 and 1),
  expected_performance numeric not null check (expected_performance between 0 and 1),
  rating_before integer check (rating_before is null or rating_before >= 0),
  rating_change integer not null default 0,
  rating_after integer check (rating_after is null or rating_after >= 0),
  xp_awarded integer not null default 0 check (xp_awarded >= 0),
  finalized_at timestamptz not null default now(),
  unique (contest_id, user_id)
);

create index if not exists idx_contest_rewards_user_history
  on public.contest_rewards(user_id, rating_division, finalized_at desc);
create index if not exists idx_contest_rewards_leaderboard
  on public.contest_rewards(rating_division, rating_after desc)
  where rating_after is not null;

alter table public.contest_rewards enable row level security;
revoke all on table public.contest_rewards from public, anon, authenticated;
grant select on table public.contest_rewards to authenticated;
grant all on table public.contest_rewards to service_role;

drop policy if exists "Users and admins can read contest rewards"
  on public.contest_rewards;
create policy "Users and admins can read contest rewards"
  on public.contest_rewards for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create table if not exists public.contest_reward_correction_log (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete restrict,
  admin_user_id uuid not null references auth.users(id),
  participant_count integer not null check (participant_count >= 0),
  xp_reversed integer not null check (xp_reversed >= 0),
  corrected_at timestamptz not null default now()
);
alter table public.contest_reward_correction_log enable row level security;
revoke all on table public.contest_reward_correction_log
  from public, anon, authenticated, service_role;
grant select on table public.contest_reward_correction_log to service_role;

create or replace function public.contest_elo_expected_score(
  p_rating integer,
  p_opponent_rating integer,
  p_scale integer
)
returns numeric
language sql
immutable
set search_path = ''
as $function$
  select 1::numeric / (
    1 + power(10::numeric, (p_opponent_rating - p_rating)::numeric / p_scale)
  );
$function$;

create or replace function public.contest_expected_seed(
  p_rating integer,
  p_opponent_ratings integer[],
  p_scale integer
)
returns numeric
language sql
immutable
set search_path = ''
as $function$
  select 1::numeric + coalesce(
    (
      select sum(
        public.contest_elo_expected_score(
          opponent_rating,
          p_rating,
          p_scale
        )
      )
      from unnest(p_opponent_ratings) as opponent_rating
    ),
    0::numeric
  );
$function$;

create or replace function public.contest_performance_equivalent_rating(
  p_rating integer,
  p_opponent_ratings integer[],
  p_target_rank numeric,
  p_scale integer
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_low numeric;
  v_high numeric;
  v_mid numeric;
  v_seed numeric;
  v_min_opponent numeric;
  v_max_opponent numeric;
begin
  if p_opponent_ratings is null or array_length(p_opponent_ratings, 1) is null then
    return p_rating::numeric;
  end if;

  select min(opponent_rating)::numeric, max(opponent_rating)::numeric
  into v_min_opponent, v_max_opponent
  from unnest(p_opponent_ratings) as opponent_rating;

  v_low := greatest(-100000, coalesce(v_min_opponent, p_rating::numeric) - 3000);
  v_high := least(100000, coalesce(v_max_opponent, p_rating::numeric) + 3000);
  v_low := least(v_low, p_rating::numeric - 3000);
  v_high := greatest(v_high, p_rating::numeric + 3000);

  while abs(v_high - v_low) > 0.05 loop
    v_mid := (v_low + v_high) / 2.0;
    v_seed := public.contest_expected_seed(
      round(v_mid)::integer,
      p_opponent_ratings,
      p_scale
    );

    if v_seed > p_target_rank then
      v_low := v_mid;
    else
      v_high := v_mid;
    end if;
  end loop;

  return (v_low + v_high) / 2.0;
end;
$function$;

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

  if not p_has_history then
    if v_delta < 0 then
      v_delta := 0;
    end if;
  end if;

  v_delta := greatest(-p_max_change::numeric, least(p_max_change::numeric, v_delta));
  return round(v_delta)::integer;
end;
$function$;

create or replace function public.contest_rating_delta(
  p_actual numeric,
  p_expected numeric,
  p_k integer,
  p_max_change integer,
  p_has_history boolean
)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case
    when not p_has_history then greatest(
      0,
      greatest(-p_max_change, least(
        p_max_change,
        round(p_k * (p_actual - p_expected))::integer
      ))
    )
    else greatest(-p_max_change, least(
      p_max_change,
      round(p_k * (p_actual - p_expected))::integer
    ))
  end;
$function$;

create or replace function public.contest_performance_xp(
  p_first_contest boolean,
  p_awards_xp boolean,
  p_score_fraction numeric,
  p_rating_change integer,
  p_starter_xp integer,
  p_score_xp_multiplier integer,
  p_rating_xp_multiplier numeric,
  p_max_xp integer,
  p_underperformance_threshold integer
)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case
    when not p_awards_xp then 0
    when p_first_contest then p_starter_xp
    when p_rating_change <= p_underperformance_threshold then 0
    else least(
      p_max_xp,
      greatest(
        0,
        round(
          p_score_xp_multiplier * greatest(0, least(1, p_score_fraction))
          + p_rating_xp_multiplier * greatest(0, p_rating_change)
        )::integer
      )
    )
  end;
$function$;

create or replace function public.prevent_finalized_contest_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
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
  v_existing_correct boolean := false;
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

  select coalesce(submission.is_correct, false)
  into v_existing_correct
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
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
  v_points_awarded := case
    when v_progression_enabled and v_is_correct then v_question_points
    else v_xp_awarded
  end;

  insert into public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded, status, submitted_at
  )
  values (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct, v_points_awarded,
    v_xp_awarded, 'evaluated', now()
  )
  on conflict (attempt_id, question_id) do update
    set answer = excluded.answer,
        is_correct = excluded.is_correct,
        points = excluded.points,
        xp_awarded = excluded.xp_awarded,
        status = 'evaluated',
        solution_images = '[]'::jsonb,
        evaluator_comment = null,
        evaluated_by = null,
        evaluated_at = null,
        submitted_at = now()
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
  v_old_points integer := 0;
  v_profile_rows integer;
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
    raise exception 'CONTEST_NOT_ENROLLED' using errcode = '42501';
  end if;

  select submission.points into v_old_points
  from public.contest_submissions as submission
  where submission.attempt_id = v_attempt_id
    and submission.question_id = p_question_id
  for update;
  if not found then
    v_old_points := 0;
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
    v_submission_id,
    v_attempt_id,
    p_question_id,
    nullif(trim(coalesce(p_answer, '')), ''),
    v_images,
    'submitted',
    false,
    0
  );

  if not v_progression_enabled then
    update public.profiles as profile
    set xp = greatest(0, profile.xp - v_old_points)
    where profile.id = v_user_id;
    get diagnostics v_profile_rows = row_count;
    if v_profile_rows <> 1 then
      raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  update public.contest_attempts
  set score = greatest(0, score - v_old_points)
  where id = v_attempt_id;

  return jsonb_build_object('status', 'submitted', 'submissionId', v_submission_id);
end;
$function$;

revoke all on function public.submit_contest_solution(uuid, uuid, text, text[])
  from public, anon;
grant execute on function public.submit_contest_solution(uuid, uuid, text, text[])
  to authenticated;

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
  v_user_id uuid;
  v_max_points integer;
  v_old_points integer;
  v_progression_enabled boolean;
  v_rubric jsonb;
  v_score bigint := 0;
  v_index integer;
  v_criterion_max numeric;
  v_criterion_score numeric;
  v_rubric_total bigint := 0;
  v_profile_rows integer;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rubric_scores) is distinct from 'array' then
    raise exception 'INVALID_SCORE' using errcode = '22023';
  end if;
  if p_evaluator_comment is not null and length(p_evaluator_comment) > 5000 then
    raise exception 'COMMENT_TOO_LONG' using errcode = '22023';
  end if;

  select submission.attempt_id into v_attempt_id
  from public.contest_submissions as submission
  where submission.id = p_submission_id;
  if not found then
    raise exception 'SUBMISSION_NOT_FOUND_OR_ALREADY_EVALUATED' using errcode = 'P0002';
  end if;
  perform 1
  from public.contest_attempts as attempt
  where attempt.id = v_attempt_id
  for update;

  select submission.question_id,
         attempt.user_id,
         submission.points,
         question.points,
         question.grading_rubric,
         contest.progression_enabled
  into v_question_id, v_user_id, v_old_points, v_max_points, v_rubric,
       v_progression_enabled
  from public.contest_submissions as submission
  join public.contest_attempts as attempt on attempt.id = submission.attempt_id
  join public.contests as contest on contest.id = attempt.contest_id
  join public.contest_questions as question
    on question.contest_id = contest.id
   and question.question_id = submission.question_id
  where submission.id = p_submission_id
    and (
      submission.status <> 'evaluated'
      or (
        contest.status = 'COMPLETED'
        and contest.finalized_at is null
      )
    )
  for update of submission;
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
      xp_awarded = case when v_progression_enabled then 0 else v_score::integer end,
      rubric_scores = p_rubric_scores,
      evaluator_comment = nullif(trim(coalesce(p_evaluator_comment, '')), ''),
      evaluated_by = auth.uid(),
      evaluated_at = now()
  where id = p_submission_id;

  if not v_progression_enabled then
    update public.profiles as profile
    set xp = greatest(0, profile.xp - v_old_points + v_score::integer)
    where profile.id = v_user_id;
    get diagnostics v_profile_rows = row_count;
    if v_profile_rows <> 1 then
      raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  update public.contest_attempts
  set score = greatest(0, score - v_old_points + v_score::integer)
  where id = v_attempt_id;

  insert into public.contest_submission_history (
    submission_id, attempt_id, question_id, answer, solution_images,
    status, is_correct, points, rubric_scores
  )
  select submission.id,
         submission.attempt_id,
         submission.question_id,
         submission.answer,
         submission.solution_images,
         submission.status,
         submission.is_correct,
         submission.points,
         submission.rubric_scores
  from public.contest_submissions as submission
  where submission.id = p_submission_id;

  return jsonb_build_object('status', 'evaluated', 'points', v_score);
end;
$function$;

revoke all on function public.grade_contest_solution(uuid, jsonb, text)
  from public, anon;
grant execute on function public.grade_contest_solution(uuid, jsonb, text)
  to authenticated;

create or replace function public.prevent_finalized_contest_settings_change()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if (
    new.progression_enabled is distinct from old.progression_enabled
    or new.is_rated is distinct from old.is_rated
    or new.awards_xp is distinct from old.awards_xp
    or new.level is distinct from old.level
  ) and (
    old.finalized_at is not null
    or exists (
      select 1 from public.contest_attempts as attempt
      where attempt.contest_id = old.id
    )
  ) then
    raise exception 'CONTEST_REWARD_SETTINGS_LOCKED' using errcode = '55000';
  end if;
  return new;
end;
$function$;

drop trigger if exists contests_lock_reward_settings
  on public.contests;
create trigger contests_lock_reward_settings
  before update on public.contests
  for each row execute function public.prevent_finalized_contest_settings_change();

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
    xp_awarded integer not null default 0
  ) on commit drop;

  insert into pg_temp.contest_reward_calculation (
    user_id, rating_division, final_points, max_points, score_fraction, final_rank
  )
  with participant_scores as (
    select
      attempt.user_id,
      attempt.rating_division,
      sum(submission.points)::integer as final_points
    from public.contest_attempts as attempt
    join public.profiles as profile on profile.id = attempt.user_id
    join public.contest_submissions as submission
      on submission.attempt_id = attempt.id
     and submission.status = 'evaluated'
    where attempt.contest_id = p_contest_id
    group by attempt.user_id, profile.level
    having count(submission.id) > 0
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

  with contest_correction as (
    select
      sum(case when rating_division is not null and v_contest.is_rated then rating_change else 0 end)::numeric as total_delta,
      count(*) as rated_count
    from pg_temp.contest_reward_calculation
    where v_contest.is_rated and rating_division is not null
  )
  update pg_temp.contest_reward_calculation as calculation
  set rating_change = case
        when not v_contest.is_rated or calculation.rating_division is null then 0
        else greatest(
          -v_settings.max_rating_change,
          least(
            v_settings.max_rating_change,
            calculation.rating_change - round(contest_correction.total_delta / nullif(contest_correction.rated_count, 0))::integer
          )
        )
      end,
      rating_after = case
        when not v_contest.is_rated or calculation.rating_division is null then null
        else greatest(0, calculation.rating_before + (
          case
            when not v_contest.is_rated or calculation.rating_division is null then 0
            else greatest(
              -v_settings.max_rating_change,
              least(
                v_settings.max_rating_change,
                calculation.rating_change - round(contest_correction.total_delta / nullif(contest_correction.rated_count, 0))::integer
              )
            )
          end
        ))
      end
  from contest_correction
  where v_contest.is_rated and calculation.rating_division is not null;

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

  update public.profiles as profile
  set xp = profile.xp + calculation.xp_awarded,
      junior_rating = case
        when v_contest.is_rated and calculation.rating_division = 'JUNIOR'
          then calculation.rating_after
        else profile.junior_rating
      end,
      senior_rating = case
        when v_contest.is_rated and calculation.rating_division = 'SENIOR'
          then calculation.rating_after
        else profile.senior_rating
      end,
      junior_max_rating = case
        when v_contest.is_rated and calculation.rating_division = 'JUNIOR'
          then greatest(coalesce(profile.junior_max_rating, 0), calculation.rating_after)
        else profile.junior_max_rating
      end,
      senior_max_rating = case
        when v_contest.is_rated and calculation.rating_division = 'SENIOR'
          then greatest(coalesce(profile.senior_max_rating, 0), calculation.rating_after)
        else profile.senior_max_rating
      end
  from pg_temp.contest_reward_calculation as calculation
  where profile.id = calculation.user_id;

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

create or replace function public.reopen_contest_rewards_for_correction(
  p_contest_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contest public.contests%rowtype;
  v_participant_count integer := 0;
  v_xp_reversed integer := 0;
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
  if v_contest.finalized_at is null or not v_contest.progression_enabled then
    raise exception 'CONTEST_NOT_FINALIZED_FOR_PROGRESSION'
      using errcode = '55000';
  end if;

  perform 1
  from public.contest_attempts as attempt
  where attempt.contest_id = p_contest_id
  order by attempt.id
  for update;

  if exists (
    select 1
    from public.contest_rewards as current_reward
    join public.contest_rewards as later_reward
      on later_reward.user_id = current_reward.user_id
     and later_reward.contest_id <> current_reward.contest_id
     and later_reward.finalized_at >= v_contest.finalized_at
    where current_reward.contest_id = p_contest_id
  ) then
    raise exception 'LATER_CONTEST_REWARDS_EXIST'
      using errcode = '55000';
  end if;

  perform 1
  from public.profiles as profile
  join public.contest_rewards as reward on reward.user_id = profile.id
  where reward.contest_id = p_contest_id
  order by profile.id
  for update of profile;

  select count(*), coalesce(sum(xp_awarded), 0)
  into v_participant_count, v_xp_reversed
  from public.contest_rewards
  where contest_id = p_contest_id;

  update public.profiles as profile
  set xp = greatest(0, profile.xp - reward.xp_awarded)
  from public.contest_rewards as reward
  where reward.contest_id = p_contest_id
    and reward.user_id = profile.id;

  update public.profiles as profile
  set junior_rating = (
        select previous.rating_after
        from public.contest_rewards as previous
        where previous.user_id = profile.id
          and previous.rating_division = 'JUNIOR'
          and previous.contest_id <> p_contest_id
          and previous.finalized_at < v_contest.finalized_at
          and previous.rating_after is not null
        order by previous.finalized_at desc
        limit 1
      ),
      junior_max_rating = (
        select max(previous.rating_after)
        from public.contest_rewards as previous
        where previous.user_id = profile.id
          and previous.rating_division = 'JUNIOR'
          and previous.contest_id <> p_contest_id
          and previous.finalized_at < v_contest.finalized_at
          and previous.rating_after is not null
      )
  where exists (
    select 1 from public.contest_rewards as reward
    where reward.contest_id = p_contest_id
      and reward.user_id = profile.id
      and reward.rating_division = 'JUNIOR'
  );

  update public.profiles as profile
  set senior_rating = (
        select previous.rating_after
        from public.contest_rewards as previous
        where previous.user_id = profile.id
          and previous.rating_division = 'SENIOR'
          and previous.contest_id <> p_contest_id
          and previous.finalized_at < v_contest.finalized_at
          and previous.rating_after is not null
        order by previous.finalized_at desc
        limit 1
      ),
      senior_max_rating = (
        select max(previous.rating_after)
        from public.contest_rewards as previous
        where previous.user_id = profile.id
          and previous.rating_division = 'SENIOR'
          and previous.contest_id <> p_contest_id
          and previous.finalized_at < v_contest.finalized_at
          and previous.rating_after is not null
      )
  where exists (
    select 1 from public.contest_rewards as reward
    where reward.contest_id = p_contest_id
      and reward.user_id = profile.id
      and reward.rating_division = 'SENIOR'
  );

  delete from public.contest_rewards
  where contest_id = p_contest_id;

  insert into public.contest_reward_correction_log (
    contest_id,
    admin_user_id,
    participant_count,
    xp_reversed
  )
  values (
    p_contest_id,
    auth.uid(),
    v_participant_count,
    v_xp_reversed
  );

  update public.contests
  set finalized_at = null
  where id = p_contest_id;

  return jsonb_build_object(
    'participantCount', v_participant_count,
    'xpReversed', v_xp_reversed
  );
end;
$function$;

revoke all on function public.finalize_contest_rewards(uuid, boolean)
  from public, anon;
grant execute on function public.finalize_contest_rewards(uuid, boolean)
  to authenticated;
revoke all on function public.reopen_contest_rewards_for_correction(uuid)
  from public, anon;
grant execute on function public.reopen_contest_rewards_for_correction(uuid)
  to authenticated;

drop policy if exists "Published contests are viewable by everyone" on public.contests;
create policy "Published and completed contests are viewable"
  on public.contests for select
  using (status in ('PUBLISHED', 'COMPLETED'));

drop policy if exists "Published contest questions are viewable"
  on public.contest_questions;
create policy "Published and completed contest questions are viewable"
  on public.contest_questions for select
  using (
    exists (
      select 1 from public.contests as contest
      where contest.id = contest_id
        and contest.status in ('PUBLISHED', 'COMPLETED')
    )
    or public.is_admin()
  );

drop policy if exists "Published questions and contest questions are viewable"
  on public.questions;
create policy "Published questions and completed contest questions are viewable"
  on public.questions for select
  using (
    is_published = true
    or exists (
      select 1
      from public.contest_questions as contest_question
      join public.contests as contest
        on contest.id = contest_question.contest_id
      where contest_question.question_id = questions.id
        and contest.status in ('PUBLISHED', 'COMPLETED')
    )
    or public.is_admin()
  );

create or replace function public.get_contest_stats(p_contest_ids uuid[])
returns table (
  contest_id uuid,
  question_count bigint,
  participant_count bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  select contest.id,
         count(distinct contest_question.id),
         count(distinct attempt.id)
  from public.contests as contest
  left join public.contest_questions as contest_question
    on contest_question.contest_id = contest.id
  left join public.contest_attempts as attempt
    on attempt.contest_id = contest.id
  where contest.id = any (p_contest_ids)
    and (
      contest.status in ('PUBLISHED', 'COMPLETED')
      or exists (
        select 1 from public.profiles as profile
        where profile.id = (select auth.uid())
          and profile.role = 'admin'
      )
    )
  group by contest.id;
$function$;

create or replace function public.get_contest_question_stats(p_contest_id uuid)
returns table (
  question_id uuid,
  correct_count bigint,
  participant_count bigint
)
language sql
stable
security definer
set search_path = ''
as $function$
  select contest_question.question_id,
         count(submission.id) filter (where submission.is_correct = true),
         count(distinct attempt.id)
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
        select 1 from public.profiles as profile
        where profile.id = (select auth.uid())
          and profile.role = 'admin'
      )
    )
  group by contest_question.question_id;
$function$;

notify pgrst, 'reload schema';