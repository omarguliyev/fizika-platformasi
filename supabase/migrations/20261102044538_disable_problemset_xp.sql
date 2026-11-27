CREATE OR REPLACE FUNCTION public.complete_problemset_question(
  p_user_id uuid,
  p_question_id uuid,
  p_xp integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_status text;
  v_total_xp integer;
BEGIN
  IF p_user_id IS NULL OR p_question_id IS NULL THEN
    RAISE EXCEPTION 'User and question are required';
  END IF;
  IF p_xp IS NULL OR p_xp < 0 OR p_xp > 50 THEN
    RAISE EXCEPTION 'XP award is outside the allowed range';
  END IF;

  INSERT INTO public.user_progress (
    user_id,
    question_id,
    status,
    last_attempt_at,
    xp_awarded
  )
  VALUES (
    p_user_id,
    p_question_id,
    'started',
    now(),
    0
  )
  ON CONFLICT (user_id, question_id) DO NOTHING;

  SELECT progress.status
  INTO v_status
  FROM public.user_progress AS progress
  WHERE progress.user_id = p_user_id
    AND progress.question_id = p_question_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Problem progress could not be loaded';
  END IF;

  IF v_status = 'completed' THEN
    SELECT profile.xp
    INTO v_total_xp
    FROM public.profiles AS profile
    WHERE profile.id = p_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'User profile could not be loaded';
    END IF;

    RETURN jsonb_build_object(
      'xpAwarded', 0,
      'totalXp', v_total_xp,
      'alreadySolved', true
    );
  END IF;

  UPDATE public.profiles AS profile
  SET xp = profile.xp + p_xp
  WHERE profile.id = p_user_id
  RETURNING profile.xp INTO v_total_xp;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile could not be updated';
  END IF;

  UPDATE public.user_progress AS progress
  SET status = 'completed',
      last_attempt_at = now(),
      xp_awarded = p_xp
  WHERE progress.user_id = p_user_id
    AND progress.question_id = p_question_id;

  RETURN jsonb_build_object(
    'xpAwarded', p_xp,
    'totalXp', v_total_xp,
    'alreadySolved', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_problemset_question(uuid, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_problemset_question(uuid, uuid, integer)
  TO service_role;