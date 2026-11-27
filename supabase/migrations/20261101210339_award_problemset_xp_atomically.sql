alter table public.user_progress
  add column if not exists xp_awarded integer not null default 0
  check (xp_awarded >= 0);

create or replace function public.complete_problemset_question(
  p_user_id uuid,
  p_question_id uuid,
  p_xp integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_xp_awarded integer;
  v_total_xp integer;
begin
  if p_user_id is null or p_question_id is null then
    raise exception 'User and question are required';
  end if;
  if p_xp is null or p_xp < 1 or p_xp > 50 then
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

  if v_status = 'completed' and v_xp_awarded > 0 then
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

  return jsonb_build_object(
    'xpAwarded', p_xp,
    'totalXp', v_total_xp,
    'alreadySolved', false
  );
end;
$$;

revoke all on function public.complete_problemset_question(uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.complete_problemset_question(uuid, uuid, integer)
  to service_role;

do $$
begin
  if to_regprocedure('public.increment_user_xp(uuid,integer)') is not null then
    execute 'revoke all on function public.increment_user_xp(uuid, integer) from public, anon, authenticated';
  end if;
end;
$$;