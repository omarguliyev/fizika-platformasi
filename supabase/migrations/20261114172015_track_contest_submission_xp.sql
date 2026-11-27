-- Tie immediate XP from legacy contest solves to their contest in the XP ledger.
do $migration$
declare
  v_definition text;
  v_old text := $source$
  if v_is_correct and v_xp_awarded > 0 then
    update public.profiles
    set xp = xp + v_xp_awarded
    where id = v_user_id
    returning xp into v_total_xp;
$source$;
  v_new text := $source$
  if v_is_correct and v_xp_awarded > 0 then
    perform set_config(
      'app.xp_transaction_context',
      jsonb_build_object(
        'type', 'contest_reward',
        'description', 'Kontest iştirakı',
        'source', 'contest_submission',
        'source_key', 'contest_submission:' || v_submission_id::text,
        'contest_id', p_contest_id::text,
        'contest_title', (
          select contest.title
          from public.contests as contest
          where contest.id = p_contest_id
        )
      )::text,
      true
    );

    update public.profiles
    set xp = xp + v_xp_awarded
    where id = v_user_id
    returning xp into v_total_xp;

    perform set_config('app.xp_transaction_context', '', true);
$source$;
begin
  v_old := replace(v_old, E'\r\n', E'\n');
  v_new := replace(v_new, E'\r\n', E'\n');

  select pg_get_functiondef(
    'public.submit_contest_answer(uuid, uuid, text)'::regprocedure
  )
  into v_definition;
  v_definition := replace(v_definition, E'\r\n', E'\n');

  if position(v_old in v_definition) = 0 then
    raise exception 'Could not locate immediate contest XP update';
  end if;

  execute replace(v_definition, v_old, v_new);
end;
$migration$;