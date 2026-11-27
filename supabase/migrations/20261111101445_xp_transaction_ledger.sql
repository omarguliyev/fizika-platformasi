create table if not exists public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sequence_number bigint not null check (sequence_number > 0),
  transaction_type text not null check (
    transaction_type in (
      'contest_reward',
      'first_contest_reward',
      'problemset_reward',
      'admin_adjustment',
      'bonus',
      'legacy_adjustment'
    )
  ),
  amount integer not null check (amount <> 0),
  previous_balance integer not null check (previous_balance >= 0),
  new_balance integer not null check (new_balance >= 0),
  contest_id uuid references public.contests(id) on delete set null,
  contest_title text,
  description text not null,
  source text not null,
  source_key text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null,
  constraint xp_transactions_balance_check
    check (new_balance = previous_balance + amount),
  constraint xp_transactions_user_sequence_unique
    unique (user_id, sequence_number),
  constraint xp_transactions_source_key_unique unique (user_id, source_key)
);

alter table public.xp_transactions enable row level security;
revoke all on table public.xp_transactions from public, anon, authenticated, service_role;
grant select on table public.xp_transactions to authenticated, service_role;

drop policy if exists "Users and admins can read XP transactions"
  on public.xp_transactions;
create policy "Users and admins can read XP transactions"
  on public.xp_transactions
  for select
  to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

create or replace function public.reject_xp_transaction_mutation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  -- Allow foreign-key cleanup while rejecting direct ledger edits.
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  raise exception 'XP_TRANSACTIONS_ARE_IMMUTABLE'
    using errcode = '42501';
end;
$function$;

revoke all on function public.reject_xp_transaction_mutation()
  from public, anon, authenticated, service_role;

drop trigger if exists xp_transactions_are_immutable
  on public.xp_transactions;
create trigger xp_transactions_are_immutable
  before update or delete on public.xp_transactions
  for each row execute function public.reject_xp_transaction_mutation();

create or replace function public.log_profile_xp_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_amount integer := new.xp - old.xp;
  v_context jsonb;
  v_reward record;
  v_type text;
  v_description text;
  v_source text;
  v_source_key text;
  v_contest_id uuid;
  v_contest_title text;
  v_actor_user_id uuid := auth.uid();
  v_sequence_number bigint;
begin
  if v_amount = 0 then
    return new;
  end if;

  v_context := nullif(
    current_setting('app.xp_transaction_context', true),
    ''
  )::jsonb;

  if v_context is not null then
    v_type := v_context ->> 'type';
    v_description := v_context ->> 'description';
    v_source := v_context ->> 'source';
    v_source_key := v_context ->> 'source_key';
    v_contest_id := nullif(v_context ->> 'contest_id', '')::uuid;
    v_contest_title := v_context ->> 'contest_title';
  else
    select reward.id, reward.contest_id, contest.title, reward.finalized_at
    into v_reward
    from public.contest_rewards as reward
    join public.contests as contest on contest.id = reward.contest_id
    where reward.user_id = new.id
      and reward.xp_awarded = v_amount
      and reward.finalized_at >= transaction_timestamp() - interval '1 minute'
      and not exists (
        select 1
        from public.xp_transactions as transaction
        where transaction.user_id = reward.user_id
          and transaction.source_key = 'contest_reward:' || reward.id::text
      )
    order by reward.finalized_at desc, reward.id desc
    limit 1;

    if found then
      v_type := case
        when not exists (
          select 1
          from public.contest_rewards as previous_reward
          join public.contests as previous_contest
            on previous_contest.id = previous_reward.contest_id
          where previous_reward.user_id = new.id
            and previous_contest.awards_xp
            and previous_reward.xp_awarded > 0
            and (previous_reward.finalized_at, previous_reward.id)
              < (v_reward.finalized_at, v_reward.id)
        ) then 'first_contest_reward'
        else 'contest_reward'
      end;
      v_description := v_reward.title;
      v_source := 'contest_rewards';
      v_source_key := 'contest_reward:' || v_reward.id::text;
      v_contest_id := v_reward.contest_id;
      v_contest_title := v_reward.title;
    else
      v_type := 'legacy_adjustment';
      v_description := 'XP balansı üçün qeydə alınmamış dəyişiklik';
      v_source := 'profile_xp_update';
      v_source_key := 'profile_update:' || gen_random_uuid()::text;
    end if;
  end if;

  if v_type is null or v_type not in (
    'contest_reward',
    'first_contest_reward',
    'problemset_reward',
    'admin_adjustment',
    'bonus',
    'legacy_adjustment'
  ) or v_source_key is null or v_source_key = '' then
    raise exception 'INVALID_XP_TRANSACTION_CONTEXT'
      using errcode = '22023';
  end if;

  select coalesce(max(transaction.sequence_number), 0) + 1
  into v_sequence_number
  from public.xp_transactions as transaction
  where transaction.user_id = new.id;

  insert into public.xp_transactions (
    user_id,
    sequence_number,
    transaction_type,
    amount,
    previous_balance,
    new_balance,
    contest_id,
    contest_title,
    description,
    source,
    source_key,
    actor_user_id,
    created_at
  )
  values (
    new.id,
    v_sequence_number,
    v_type,
    v_amount,
    old.xp,
    new.xp,
    v_contest_id,
    v_contest_title,
    coalesce(nullif(btrim(v_description), ''), 'XP dəyişikliyi'),
    coalesce(nullif(v_source, ''), 'database'),
    v_source_key,
    v_actor_user_id,
    coalesce(nullif(v_context ->> 'created_at', '')::timestamptz, now())
  )
  on conflict (user_id, source_key) do nothing;

  if not found then
    raise exception 'XP_TRANSACTION_ALREADY_RECORDED'
      using errcode = '23505';
  end if;

  return new;
end;
$function$;

revoke all on function public.log_profile_xp_change()
  from public, anon, authenticated, service_role;

drop trigger if exists profiles_log_xp_change on public.profiles;
create trigger profiles_log_xp_change
  after update of xp on public.profiles
  for each row
  when (old.xp is distinct from new.xp)
  execute function public.log_profile_xp_change();

create temporary table xp_backfill_events (
  user_id uuid not null,
  transaction_type text not null,
  amount integer not null,
  contest_id uuid,
  contest_title text,
  description text not null,
  source text not null,
  source_key text not null,
  created_at timestamptz not null,
  primary key (user_id, source_key)
) on commit drop;

insert into xp_backfill_events (
  user_id,
  transaction_type,
  amount,
  contest_id,
  contest_title,
  description,
  source,
  source_key,
  created_at
)
select
  reward.user_id,
  'contest_reward',
  reward.xp_awarded,
  reward.contest_id,
  contest.title,
  contest.title,
  'contest_rewards',
  'contest_reward:' || reward.id::text,
  reward.finalized_at
from public.contest_rewards as reward
join public.contests as contest on contest.id = reward.contest_id
where reward.xp_awarded <> 0
on conflict (user_id, source_key) do nothing;

insert into xp_backfill_events (
  user_id,
  transaction_type,
  amount,
  description,
  source,
  source_key,
  created_at
)
select
  progress.user_id,
  'problemset_reward',
  progress.xp_awarded,
  question.title,
  'user_progress',
  'problemset:' || progress.question_id::text,
  coalesce(progress.last_attempt_at, progress.updated_at, progress.created_at)
from public.user_progress as progress
join public.questions as question on question.id = progress.question_id
where progress.status = 'completed'
  and progress.xp_awarded > 0
on conflict (user_id, source_key) do nothing;

insert into xp_backfill_events (
  user_id,
  transaction_type,
  amount,
  contest_id,
  contest_title,
  description,
  source,
  source_key,
  created_at
)
with history_deltas as (
  select
    attempt.user_id,
    contest.id as contest_id,
    contest.title as contest_title,
    history.id as history_id,
    history.submission_id,
    history.points
      - coalesce(
          lag(history.points) over (
            partition by history.submission_id
            order by history.submitted_at, history.id
          ),
          0
        ) as amount,
    history.status,
    history.submitted_at
  from public.contest_submission_history as history
  join public.contest_attempts as attempt on attempt.id = history.attempt_id
  join public.contests as contest on contest.id = attempt.contest_id
  where not contest.progression_enabled
    and not exists (
      select 1
      from public.contest_rewards as reward
      where reward.user_id = attempt.user_id
        and reward.contest_id = contest.id
    )
)
select
  history.user_id,
  case when history.amount < 0 then 'admin_adjustment' else 'contest_reward' end,
  history.amount,
  history.contest_id,
  history.contest_title,
  case
    when history.amount < 0 then history.contest_title || ' — nəticə düzəlişi'
    else history.contest_title
  end,
  'contest_submission_history',
  'contest_submission_history:' || history.history_id::text,
  history.submitted_at
from history_deltas as history
where history.status = 'evaluated'
  and history.amount <> 0
on conflict (user_id, source_key) do nothing;

insert into xp_backfill_events (
  user_id,
  transaction_type,
  amount,
  contest_id,
  contest_title,
  description,
  source,
  source_key,
  created_at
)
select
  attempt.user_id,
  'contest_reward',
  submission.xp_awarded,
  contest.id,
  contest.title,
  contest.title,
  'contest_submissions',
  'contest_submission:' || submission.id::text,
  submission.submitted_at
from public.contest_submissions as submission
join public.contest_attempts as attempt on attempt.id = submission.attempt_id
join public.contests as contest on contest.id = attempt.contest_id
where submission.xp_awarded <> 0
  and not contest.progression_enabled
  and not exists (
    select 1
    from public.contest_rewards as reward
    where reward.user_id = attempt.user_id
      and reward.contest_id = contest.id
  )
  and not exists (
    select 1
    from public.contest_submission_history as history
    where history.submission_id = submission.id
  )
on conflict (user_id, source_key) do nothing;

with first_contest_transactions as (
  select user_id, source_key
  from (
    select
      user_id,
      source_key,
      row_number() over (
        partition by user_id
        order by created_at, source_key
      ) as contest_number
    from xp_backfill_events
    where transaction_type = 'contest_reward'
      and amount > 0
  ) as ranked
  where contest_number = 1
)
update xp_backfill_events as event
set transaction_type = 'first_contest_reward'
from first_contest_transactions as first_event
where event.user_id = first_event.user_id
  and event.source_key = first_event.source_key;

create temporary table xp_backfill_opening on commit drop as
with running as (
  select
    event.user_id,
    sum(event.amount) over (
      partition by event.user_id
      order by event.created_at, event.source_key
      rows between unbounded preceding and current row
    ) as running_amount
  from xp_backfill_events as event
),
event_totals as (
  select event.user_id, sum(event.amount)::bigint as event_total
  from xp_backfill_events as event
  group by event.user_id
),
running_totals as (
  select running.user_id, min(running.running_amount)::bigint as minimum_running_amount
  from running
  group by running.user_id
),
totals as (
  select
    profile.id as user_id,
    profile.xp as current_xp,
    profile.created_at,
    coalesce(event_totals.event_total, 0)::bigint as event_total,
    coalesce(running_totals.minimum_running_amount, 0)::bigint as minimum_running_amount
  from public.profiles as profile
  left join event_totals on event_totals.user_id = profile.id
  left join running_totals on running_totals.user_id = profile.id
  where not exists (
    select 1
    from public.xp_transactions as transaction
    where transaction.user_id = profile.id
  )
)
select
  user_id,
  current_xp,
  created_at,
  greatest(
    0,
    -minimum_running_amount,
    current_xp::bigint - event_total
  )::integer as opening_balance,
  (
    current_xp::bigint
    - greatest(
        0,
        -minimum_running_amount,
        current_xp::bigint - event_total
      )
    - event_total
  )::integer as reconciliation_amount
from totals;

insert into public.xp_transactions (
  user_id,
  sequence_number,
  transaction_type,
  amount,
  previous_balance,
  new_balance,
  description,
  source,
  source_key,
  created_at
)
with migration_events as (
  select
    opening.user_id,
    'legacy_adjustment'::text as transaction_type,
    opening.opening_balance as amount,
    'Legacy açılış balansı — əvvəlki XP tranzaksiya qeydləri mövcud deyil'::text
      as description,
    'xp_ledger_migration'::text as source,
    'opening_balance:' || opening.user_id::text as source_key,
    least(
      opening.created_at,
      coalesce(
        (
          select min(event.created_at) - interval '1 microsecond'
          from xp_backfill_events as event
          where event.user_id = opening.user_id
        ),
        opening.created_at
      )
    ) as created_at
  from xp_backfill_opening as opening
  where opening.opening_balance > 0

  union all

  select
    event.user_id,
    event.transaction_type,
    event.amount,
    event.description,
    event.source,
    event.source_key,
    event.created_at
  from xp_backfill_events as event
  join xp_backfill_opening as opening
    on opening.user_id = event.user_id

  union all

  select
    opening.user_id,
    'legacy_adjustment',
    opening.reconciliation_amount,
    'Legacy XP balansının audit olunan yekun uyğunlaşdırılması',
    'xp_ledger_migration',
    'balance_reconciliation:' || opening.user_id::text,
    greatest(
      statement_timestamp(),
      coalesce(
        (
          select max(event.created_at) + interval '1 microsecond'
          from xp_backfill_events as event
          where event.user_id = opening.user_id
        ),
        statement_timestamp()
      )
    )
  from xp_backfill_opening as opening
  where opening.reconciliation_amount <> 0
),
balances as (
  select
    event.*,
    coalesce(
      sum(event.amount) over (
        partition by event.user_id
        order by event.created_at, event.source_key
        rows between unbounded preceding and 1 preceding
      ),
      0
    )::bigint as previous_balance,
    row_number() over (
      partition by event.user_id
      order by event.created_at, event.source_key
    )::bigint as sequence_number
  from migration_events as event
)
select
  user_id,
  sequence_number,
  transaction_type,
  amount,
  previous_balance::integer,
  (previous_balance + amount)::integer,
  description,
  source,
  source_key,
  created_at
from balances
on conflict (user_id, source_key) do nothing;

do $verify_backfill$
begin
  if exists (
    select 1
    from public.profiles as profile
    left join lateral (
      select transaction.new_balance
      from public.xp_transactions as transaction
      where transaction.user_id = profile.id
      order by transaction.sequence_number desc
      limit 1
    ) as latest on true
    where profile.xp <> coalesce(latest.new_balance, 0)
  ) then
    raise exception 'XP_LEDGER_BACKFILL_BALANCE_MISMATCH';
  end if;
end;
$verify_backfill$;

create or replace function public.complete_problemset_question(
  p_user_id uuid,
  p_question_id uuid,
  p_xp integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
  v_xp_awarded integer;
  v_total_xp integer;
  v_question_title text;
begin
  if p_user_id is null or p_question_id is null then
    raise exception 'User and question are required';
  end if;
  if p_xp is null or p_xp < 0 or p_xp > 50 then
    raise exception 'XP award is outside the allowed range';
  end if;

  insert into public.user_progress (
    user_id,
    question_id,
    status,
    last_attempt_at,
    xp_awarded
  )
  values (
    p_user_id,
    p_question_id,
    'started',
    now(),
    0
  )
  on conflict (user_id, question_id) do nothing;

  select progress.status, progress.xp_awarded
  into v_status, v_xp_awarded
  from public.user_progress as progress
  where progress.user_id = p_user_id
    and progress.question_id = p_question_id
  for update;

  if not found then
    raise exception 'Problem progress could not be loaded';
  end if;

  if v_status = 'completed' then
    select profile.xp
    into v_total_xp
    from public.profiles as profile
    where profile.id = p_user_id;

    if not found then
      raise exception 'User profile could not be loaded';
    end if;

    return jsonb_build_object(
      'xpAwarded', 0,
      'totalXp', v_total_xp,
      'alreadySolved', true
    );
  end if;

  select question.title
  into v_question_title
  from public.questions as question
  where question.id = p_question_id;

  if not found then
    raise exception 'Question could not be loaded';
  end if;

  perform set_config(
    'app.xp_transaction_context',
    jsonb_build_object(
      'type', 'problemset_reward',
      'description', v_question_title,
      'source', 'complete_problemset_question',
      'source_key', 'problemset:' || p_user_id::text || ':' || p_question_id::text
    )::text,
    true
  );

  update public.profiles as profile
  set xp = profile.xp + p_xp
  where profile.id = p_user_id
  returning profile.xp into v_total_xp;

  if not found then
    raise exception 'User profile could not be updated';
  end if;

  update public.user_progress as progress
  set status = 'completed',
      last_attempt_at = now(),
      xp_awarded = p_xp
  where progress.user_id = p_user_id
    and progress.question_id = p_question_id;

  perform set_config('app.xp_transaction_context', '', true);

  return jsonb_build_object(
    'xpAwarded', p_xp,
    'totalXp', v_total_xp,
    'alreadySolved', false
  );
end;
$function$;

revoke all on function public.complete_problemset_question(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.complete_problemset_question(uuid, uuid, integer)
  to service_role;

create or replace function public.record_admin_xp_transaction(
  p_user_id uuid,
  p_amount integer,
  p_transaction_type text,
  p_description text,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.xp_transactions%rowtype;
  v_balance integer;
  v_source_key text := 'admin_request:' || p_request_id::text;
begin
  if auth.uid() is null or not public.is_admin() then
    raise exception 'ADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_user_id is null
    or p_request_id is null
    or p_amount is null
    or p_amount = 0
  then
    raise exception 'INVALID_XP_TRANSACTION' using errcode = '22023';
  end if;
  if p_transaction_type is null
    or p_transaction_type not in ('admin_adjustment', 'bonus')
  then
    raise exception 'INVALID_XP_TRANSACTION_TYPE' using errcode = '22023';
  end if;
  if nullif(btrim(p_description), '') is null then
    raise exception 'XP_TRANSACTION_DESCRIPTION_REQUIRED'
      using errcode = '22023';
  end if;

  select transaction.*
  into v_existing
  from public.xp_transactions as transaction
  where transaction.user_id = p_user_id
    and transaction.source_key = v_source_key;
  if found then
    if v_existing.amount <> p_amount
      or v_existing.transaction_type <> p_transaction_type
      or v_existing.description <> btrim(p_description) then
      raise exception 'XP_REQUEST_ID_REUSED'
        using errcode = '23505';
    end if;
    return jsonb_build_object(
      'transactionId', v_existing.id,
      'balance', v_existing.new_balance,
      'alreadyApplied', true
    );
  end if;

  select profile.xp
  into v_balance
  from public.profiles as profile
  where profile.id = p_user_id
  for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_balance + p_amount < 0 then
    raise exception 'XP_BALANCE_CANNOT_BE_NEGATIVE'
      using errcode = '22023';
  end if;

  select transaction.*
  into v_existing
  from public.xp_transactions as transaction
  where transaction.user_id = p_user_id
    and transaction.source_key = v_source_key;
  if found then
    if v_existing.amount <> p_amount
      or v_existing.transaction_type <> p_transaction_type
      or v_existing.description <> btrim(p_description) then
      raise exception 'XP_REQUEST_ID_REUSED'
        using errcode = '23505';
    end if;
    return jsonb_build_object(
      'transactionId', v_existing.id,
      'balance', v_existing.new_balance,
      'alreadyApplied', true
    );
  end if;

  perform set_config(
    'app.xp_transaction_context',
    jsonb_build_object(
      'type', p_transaction_type,
      'description', btrim(p_description),
      'source', 'record_admin_xp_transaction',
      'source_key', v_source_key
    )::text,
    true
  );

  update public.profiles as profile
  set xp = profile.xp + p_amount
  where profile.id = p_user_id
  returning profile.xp into v_balance;

  perform set_config('app.xp_transaction_context', '', true);

  select transaction.*
  into v_existing
  from public.xp_transactions as transaction
  where transaction.user_id = p_user_id
    and transaction.source_key = v_source_key;

  return jsonb_build_object(
    'transactionId', v_existing.id,
    'balance', v_balance,
    'alreadyApplied', false
  );
end;
$function$;

revoke all on function public.record_admin_xp_transaction(uuid, integer, text, text, uuid)
  from public, anon;
grant execute on function public.record_admin_xp_transaction(uuid, integer, text, text, uuid)
  to authenticated;