-- Make contest finalization observable, retryable, and automatic after the end
-- time. Existing scoring records remain authoritative; this migration does not
-- recalculate historical contests.

alter table public.contests
  add column if not exists finalization_status text not null default 'NOT_STARTED',
  add column if not exists finalization_error text;

update public.contests
set finalization_status = 'FINALIZED'
where finalized_at is not null
  and finalization_status = 'NOT_STARTED';

do $constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'contests_finalization_status_check'
      and conrelid = 'public.contests'::regclass
  ) then
    alter table public.contests
      add constraint contests_finalization_status_check
      check (finalization_status in (
        'NOT_STARTED',
        'AWAITING_EVALUATION',
        'FINALIZING',
        'FINALIZED',
        'FAILED'
      ));
  end if;
end;
$constraint$;

create table if not exists public.contest_finalization_runs (
  id uuid primary key default gen_random_uuid(),
  contest_id uuid not null references public.contests(id) on delete cascade,
  initiated_by uuid references auth.users(id) on delete set null,
  initiated_via text not null check (
    initiated_via in ('manual', 'automatic', 'retry', 'correction')
  ),
  status text not null check (status in (
    'running',
    'awaiting_evaluation',
    'succeeded',
    'failed'
  )),
  failed_step text,
  error_code text,
  error_message text,
  retry_of uuid references public.contest_finalization_runs(id) on delete set null,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_contest_finalization_runs_history
  on public.contest_finalization_runs(contest_id, started_at desc);

create table if not exists public.contest_reward_xp_ledger (
  contest_id uuid not null references public.contests(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  xp_awarded integer not null check (xp_awarded >= 0),
  awarded_at timestamptz not null default now(),
  primary key (contest_id, user_id)
);

insert into public.contest_reward_xp_ledger (
  contest_id,
  user_id,
  xp_awarded,
  awarded_at
)
select reward.contest_id, reward.user_id, reward.xp_awarded, reward.finalized_at
from public.contest_rewards as reward
join public.contests as contest on contest.id = reward.contest_id
where contest.awards_xp
on conflict (contest_id, user_id) do nothing;

alter table public.contest_reward_xp_ledger enable row level security;
revoke all on table public.contest_reward_xp_ledger
  from public, anon, authenticated, service_role;

alter table public.contest_reward_correction_log
  add column if not exists xp_preserved integer not null default 0
    check (xp_preserved >= 0);

alter table public.contest_finalization_runs enable row level security;
revoke all on table public.contest_finalization_runs from public, anon, authenticated;
grant select on table public.contest_finalization_runs to authenticated;
drop policy if exists "Admins can read contest finalization history"
  on public.contest_finalization_runs;
create policy "Admins can read contest finalization history"
  on public.contest_finalization_runs for select to authenticated
  using (public.is_admin());

-- Repair the deployed function definition without changing its public contract.
-- It must score every registered participant, including participants with zero
-- evaluated answers, and group by the selected rating division.
do $repair$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.finalize_contest_rewards(uuid,boolean)'::regprocedure
  );

  v_old := $source$
if auth.uid() is null or not exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
$source$;
  v_new := $source$
if current_setting('app.contest_finalization_worker', true) is distinct from 'true'
    and (
      auth.uid() is null
      or not exists (
        select 1
        from public.profiles as profile
        where profile.id = auth.uid()
          and profile.role = 'admin'
      )
    ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate finalization authorization guard';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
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
$source$;
  v_new := $source$
null;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate progression-only finalization branch';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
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
      coalesce(sum(submission.points), 0)::integer as final_points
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
    raise exception 'Could not locate participant score aggregation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$repair$;

do $progression$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.capture_contest_reward_snapshot()'::regprocedure
  );
  v_old := $source$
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
$source$;
  v_new := $source$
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
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate reward snapshot eligibility guard';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;

  v_definition := pg_get_functiondef(
    'public.finalize_contest_rewards(uuid,boolean)'::regprocedure
  );
  v_old := $source$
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
$source$;
  v_new := $source$
update pg_temp.contest_reward_calculation as calculation
  set xp_awarded = coalesce((
        select ledger.xp_awarded
        from public.contest_reward_xp_ledger as ledger
        where ledger.contest_id = p_contest_id
          and ledger.user_id = calculation.user_id
      ), public.contest_performance_xp(
        not exists (
          select 1
          from public.contest_reward_xp_ledger as previous_reward
          join public.contests as previous_contest
            on previous_contest.id = previous_reward.contest_id
          where previous_reward.user_id = calculation.user_id
            and previous_reward.contest_id <> p_contest_id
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
      ));
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest XP calculation';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
insert into public.contest_rewards (
$source$;
  v_new := $source$
drop table if exists pg_temp.contest_reward_new_xp;

create temporary table contest_reward_new_xp (
    user_id uuid primary key
  ) on commit drop;

  insert into pg_temp.contest_reward_new_xp (user_id)
  select calculation.user_id
  from pg_temp.contest_reward_calculation as calculation
  where v_contest.awards_xp
    and not exists (
      select 1
      from public.contest_reward_xp_ledger as ledger
      where ledger.contest_id = p_contest_id
        and ledger.user_id = calculation.user_id
    );

  insert into public.contest_reward_xp_ledger (
    contest_id,
    user_id,
    xp_awarded
  )
  select p_contest_id, calculation.user_id, calculation.xp_awarded
  from pg_temp.contest_reward_calculation as calculation
  join pg_temp.contest_reward_new_xp as new_award
    on new_award.user_id = calculation.user_id
  on conflict (contest_id, user_id) do nothing;

  insert into public.contest_rewards (
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate contest reward insertion';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$set xp = profile.xp + calculation.xp_awarded,$source$;
  v_new := $source$
set xp = profile.xp + case
        when exists (
          select 1
          from pg_temp.contest_reward_new_xp as new_award
          where new_award.user_id = calculation.user_id
        ) then calculation.xp_awarded
        else 0
      end,
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate profile XP update';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$progression$;

do $correction$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.reopen_contest_rewards_for_correction(uuid)'::regprocedure
  );
  v_old := $source$
if v_contest.finalized_at is null or not v_contest.progression_enabled then
    raise exception 'CONTEST_NOT_FINALIZED_FOR_PROGRESSION'
      using errcode = '55000';
  end if;
$source$;
  v_new := $source$
if v_contest.finalized_at is null then
    raise exception 'CONTEST_NOT_FINALIZED'
      using errcode = '55000';
  end if;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate correction eligibility guard';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
update public.profiles as profile
  set xp = greatest(0, profile.xp - reward.xp_awarded)
  from public.contest_rewards as reward
  where reward.contest_id = p_contest_id
    and reward.user_id = profile.id;
$source$;
  v_new := $source$
null;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate correction XP reversal';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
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
$source$;
  v_new := $source$
insert into public.contest_reward_correction_log (
    contest_id,
    admin_user_id,
    participant_count,
    xp_reversed,
    xp_preserved
  )
  values (
    p_contest_id,
    auth.uid(),
    v_participant_count,
    0,
    v_xp_reversed
  );
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate correction XP audit record';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
return jsonb_build_object(
    'participantCount', v_participant_count,
    'xpReversed', v_xp_reversed
  );
$source$;
  v_new := $source$
return jsonb_build_object(
    'participantCount', v_participant_count,
    'xpReversed', 0,
    'xpPreserved', v_xp_reversed
  );
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate correction result';
  end if;
  v_definition := replace(v_definition, v_old, v_new);
  execute v_definition;
end;
$correction$;

-- Contest points are recorded on submissions; account XP is awarded only
-- during finalization, never as an immediate side effect of answering/grading.
do $answer$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_answer(uuid,uuid,text)'::regprocedure
  );
  v_old := $source$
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
$source$;
  v_new := $source$
v_xp_awarded := 0;
  v_points_awarded := case when v_is_correct then v_question_points else 0 end;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate automatic answer scoring block';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$answer$;

do $solution$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  v_definition := pg_get_functiondef(
    'public.submit_contest_solution(uuid,uuid,text,text[])'::regprocedure
  );
  v_old := $source$
if not v_progression_enabled then
    update public.profiles as profile
    set xp = greatest(0, profile.xp - v_old_points)
    where profile.id = v_user_id;
    get diagnostics v_profile_rows = row_count;
    if v_profile_rows <> 1 then
      raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;
$source$;
  v_new := $source$
null;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate solution submission XP adjustment';
  end if;
  execute replace(v_definition, v_old, v_new);

  v_definition := pg_get_functiondef(
    'public.grade_contest_solution(uuid,jsonb,text)'::regprocedure
  );
  v_old := $source$
xp_awarded = case when v_progression_enabled then 0 else v_score::integer end,
$source$;
  v_new := $source$
xp_awarded = 0,
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate manual grading XP assignment';
  end if;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $source$
if not v_progression_enabled then
    update public.profiles as profile
    set xp = greatest(0, profile.xp - v_old_points + v_score::integer)
    where profile.id = v_user_id;
    get diagnostics v_profile_rows = row_count;
    if v_profile_rows <> 1 then
      raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;
$source$;
  v_new := $source$
null;
$source$;
  v_old := btrim(v_old, E'\r\n');
  v_new := btrim(v_new, E'\r\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate manual grading XP adjustment';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$solution$;

create or replace function public.finalize_contest_rewards_with_audit(
  p_contest_id uuid,
  p_add_to_problemset boolean,
  p_initiated_via text default 'manual'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_contest public.contests%rowtype;
  v_run_id uuid;
  v_retry_of uuid;
  v_result jsonb;
  v_status text;
  v_sqlstate text;
  v_error text;
begin
  if current_setting('app.contest_finalization_worker', true) is distinct from 'true'
    and (
      v_actor is null
      or not exists (
        select 1 from public.profiles as profile
        where profile.id = v_actor and profile.role = 'admin'
      )
    ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_initiated_via not in ('manual', 'automatic') then
    raise exception 'INVALID_FINALIZATION_SOURCE' using errcode = '22023';
  end if;

  select * into v_contest
  from public.contests
  where id = p_contest_id
  for update;
  if not found then
    raise exception 'CONTEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  select run.id into v_retry_of
  from public.contest_finalization_runs as run
  where run.contest_id = p_contest_id
    and run.status in ('awaiting_evaluation', 'failed')
  order by run.started_at desc
  limit 1;

  insert into public.contest_finalization_runs (
    contest_id,
    initiated_by,
    initiated_via,
    status,
    retry_of
  )
  values (
    p_contest_id,
    v_actor,
    case when v_retry_of is not null then 'retry' else p_initiated_via end,
    'running',
    v_retry_of
  )
  returning id into v_run_id;

  update public.contests
  set finalization_status = 'FINALIZING',
      finalization_error = null
  where id = p_contest_id;

  begin
    if v_contest.ends_at is not null and v_contest.ends_at > now() then
      raise exception 'CONTEST_NOT_ENDED' using errcode = '55000';
    end if;

    v_result := public.finalize_contest_rewards(
      p_contest_id,
      p_add_to_problemset
    );

    update public.contests
    set finalization_status = 'FINALIZED',
        finalization_error = null
    where id = p_contest_id;
    update public.contest_finalization_runs
    set status = 'succeeded',
        completed_at = now()
    where id = v_run_id;

    return v_result || jsonb_build_object(
      'success', true,
      'finalizationStatus', 'FINALIZED',
      'runId', v_run_id
    );
  exception when others then
    get stacked diagnostics
      v_sqlstate = returned_sqlstate,
      v_error = message_text;
    v_status := case
      when v_error like 'CONTEST_HAS_UNGRADED_SUBMISSIONS%' then 'AWAITING_EVALUATION'
      else 'FAILED'
    end;

    update public.contests
    set finalization_status = v_status,
        finalization_error = v_error
    where id = p_contest_id;
    update public.contest_finalization_runs
    set status = case
          when v_status = 'AWAITING_EVALUATION' then 'awaiting_evaluation'
          else 'failed'
        end,
        failed_step = case
          when v_status = 'AWAITING_EVALUATION' then 'evaluation'
          else 'finalization'
        end,
        error_code = v_sqlstate,
        error_message = v_error,
        completed_at = now()
    where id = v_run_id;

    return jsonb_build_object(
      'success', false,
      'finalizationStatus', v_status,
      'runId', v_run_id,
      'errorCode', v_sqlstate,
      'errorMessage', v_error
    );
  end;
end;
$function$;

revoke all on function public.finalize_contest_rewards_with_audit(uuid, boolean, text)
  from public, anon;
grant execute on function public.finalize_contest_rewards_with_audit(uuid, boolean, text)
  to authenticated;
revoke execute on function public.finalize_contest_rewards(uuid, boolean)
  from authenticated;

create or replace function public.reopen_contest_rewards_with_audit(
  p_contest_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run_id uuid;
  v_result jsonb;
  v_sqlstate text;
  v_error text;
begin
  if v_actor is null or not exists (
    select 1 from public.profiles as profile
    where profile.id = v_actor and profile.role = 'admin'
  ) then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;

  insert into public.contest_finalization_runs (
    contest_id,
    initiated_by,
    initiated_via,
    status
  )
  values (p_contest_id, v_actor, 'correction', 'running')
  returning id into v_run_id;

  begin
    v_result := public.reopen_contest_rewards_for_correction(p_contest_id);
    update public.contests
    set finalization_status = 'NOT_STARTED',
        finalization_error = null
    where id = p_contest_id;
    update public.contest_finalization_runs
    set status = 'succeeded',
        failed_step = 'correction',
        completed_at = now()
    where id = v_run_id;
    return v_result || jsonb_build_object('runId', v_run_id);
  exception when others then
    get stacked diagnostics
      v_sqlstate = returned_sqlstate,
      v_error = message_text;
    update public.contest_finalization_runs
    set status = 'failed',
        failed_step = 'correction',
        error_code = v_sqlstate,
        error_message = v_error,
        completed_at = now()
    where id = v_run_id;
    return jsonb_build_object(
      'success', false,
      'runId', v_run_id,
      'errorCode', v_sqlstate,
      'errorMessage', v_error
    );
  end;
end;
$function$;

revoke all on function public.reopen_contest_rewards_with_audit(uuid)
  from public, anon;
grant execute on function public.reopen_contest_rewards_with_audit(uuid)
  to authenticated;

create or replace function public.finalize_expired_contests()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_contest record;
  v_pending_count integer;
  v_processed integer := 0;
begin
  perform set_config('app.contest_finalization_worker', 'true', true);

  for v_contest in
    select contest.id, contest.publish_to_problemset, contest.finalization_status
    from public.contests as contest
    where contest.status = 'PUBLISHED'
      and contest.ends_at is not null
      and contest.ends_at <= now()
      and contest.finalized_at is null
    order by contest.ends_at, contest.id
    limit 50
    for update skip locked
  loop
    select count(*)::integer into v_pending_count
    from public.contest_submissions as submission
    join public.contest_attempts as attempt on attempt.id = submission.attempt_id
    where attempt.contest_id = v_contest.id
      and submission.status in ('submitted', 'under_review');

    if v_pending_count > 0
      and v_contest.finalization_status = 'AWAITING_EVALUATION' then
      continue;
    end if;

    perform public.finalize_contest_rewards_with_audit(
      v_contest.id,
      v_contest.publish_to_problemset,
      'automatic'
    );
    v_processed := v_processed + 1;
  end loop;

  return v_processed;
end;
$function$;

revoke all on function public.finalize_expired_contests()
  from public, anon, authenticated, service_role;

do $schedule$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'finalize-expired-contests'
  limit 1;
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
  perform cron.schedule(
    'finalize-expired-contests',
    '* * * * *',
    'select public.finalize_expired_contests();'
  );
end;
$schedule$;

notify pgrst, 'reload schema';