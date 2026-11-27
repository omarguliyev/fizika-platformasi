-- Migration 20261027150000: Update submit_contest_answer RPC for choice-based answers
--
-- Extends the submit_contest_answer function to handle multiple_choice and
-- multiple_select questions by comparing selected choice IDs against the
-- is_correct flags in question_choices.
-- Backward-compatible: text-based answers (written / numerical) continue to
-- use the existing accepted_answers / tolerance logic.

-- Fetch question type alongside existing fields so we can branch on it.
-- (The existing function selects starting_xp, accepted_answers, tolerance;
--  we add question_type to that SELECT.)

CREATE OR REPLACE FUNCTION public.submit_contest_answer(
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt_id uuid;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_starting_xp integer;
  v_accepted_answers text;
  v_tolerance numeric;
  v_question_type text;
  v_is_correct boolean;
  v_existing_correct boolean := false;
  v_participant_count integer;
  v_solved_count integer;
  v_xp_awarded integer := 0;
  v_total_xp integer;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED' USING ERRCODE = '28000';
  END IF;
  IF p_answer IS NULL OR length(trim(p_answer)) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'INVALID_ANSWER' USING ERRCODE = '22023';
  END IF;

  SELECT contest.starts_at, contest.ends_at
  INTO v_starts_at, v_ends_at
  FROM public.contests AS contest
  WHERE contest.id = p_contest_id
    AND contest.status = 'PUBLISHED';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTEST_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF v_starts_at IS NOT NULL AND v_starts_at > now() THEN
    RAISE EXCEPTION 'CONTEST_NOT_STARTED' USING ERRCODE = '22023';
  END IF;
  IF v_ends_at IS NOT NULL AND v_ends_at <= now() THEN
    RAISE EXCEPTION 'CONTEST_ENDED' USING ERRCODE = '22023';
  END IF;

  SELECT attempt.id
  INTO v_attempt_id
  FROM public.contest_attempts AS attempt
  WHERE attempt.user_id = v_user_id
    AND attempt.contest_id = p_contest_id
    AND attempt.status = 'in_progress'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTEST_NOT_ENROLLED' USING ERRCODE = '42501';
  END IF;

  SELECT contest_question.starting_xp,
         COALESCE(NULLIF(solution.accepted_answers, ''), solution.correct_answer),
         solution.tolerance,
         question.question_type
  INTO v_starting_xp, v_accepted_answers, v_tolerance, v_question_type
  FROM public.contest_questions AS contest_question
  JOIN public.question_solutions AS solution
    ON solution.question_id = contest_question.question_id
  JOIN public.questions AS question
    ON question.id = contest_question.question_id
  WHERE contest_question.contest_id = p_contest_id
    AND contest_question.question_id = p_question_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'QUESTION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(existing.is_correct, false)
  INTO v_existing_correct
  FROM public.contest_submissions AS existing
  WHERE existing.attempt_id = v_attempt_id
    AND existing.question_id = p_question_id
  FOR UPDATE;
  IF v_existing_correct THEN
    RAISE EXCEPTION 'QUESTION_ALREADY_SOLVED' USING ERRCODE = '23505';
  END IF;

  -- Branch on question type.
  IF v_question_type IN ('multiple_choice', 'multiple_select') THEN
    -- p_answer is expected to be comma-separated choice IDs.
    v_is_correct := EXISTS (
      SELECT 1
      FROM unnest(string_to_array(trim(p_answer), ',')) AS selected(choice_id)
      JOIN public.question_choices AS choice
        ON choice.id = selected.choice_id
       AND choice.question_id = p_question_id
      GROUP BY choice.is_correct
      HAVING
        -- For multiple_choice: exactly one selected, and it is correct.
        (v_question_type = 'multiple_choice'
          AND count(*) = 1
          AND bool_or(choice.is_correct)
          AND NOT bool_or(NOT choice.is_correct))
        OR
        -- For multiple_select: selected set exactly equals correct set.
        (v_question_type = 'multiple_select'
          AND count(*) = (
            SELECT count(*) FROM public.question_choices
            WHERE question_id = p_question_id AND is_correct
          )
          AND bool_and(choice.is_correct))
    );
  ELSE
    -- Text-based answer: existing accepted_answers / tolerance logic.
    v_is_correct := EXISTS (
      SELECT 1
      FROM unnest(
        string_to_array(
          COALESCE(NULLIF(v_accepted_answers, ''), ''),
          E'\n'
        )
      ) AS accepted(answer)
      WHERE lower(normalize(regexp_replace(trim(accepted.answer), '\s+', ' ', 'g'), NFC))
        = lower(normalize(regexp_replace(trim(p_answer), '\s+', ' ', 'g'), NFC))
        OR (
          replace(trim(p_answer), ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND replace(trim(accepted.answer), ',', '.') ~ '^-?[0-9]+(\.[0-9]+)?$'
          AND abs(
            replace(trim(p_answer), ',', '.')::numeric
            - replace(trim(accepted.answer), ',', '.')::numeric
          ) <= COALESCE(v_tolerance, 0)
        )
    );
  END IF;

  SELECT count(*)::integer
  INTO v_participant_count
  FROM public.contest_attempts AS attempt
  WHERE attempt.contest_id = p_contest_id;

  SELECT count(*)::integer
  INTO v_solved_count
  FROM public.contest_submissions AS submission
  JOIN public.contest_attempts AS attempt
    ON attempt.id = submission.attempt_id
  WHERE attempt.contest_id = p_contest_id
    AND submission.question_id = p_question_id
    AND submission.is_correct = true;

  IF v_is_correct THEN
    v_xp_awarded := GREATEST(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count)::numeric
        / GREATEST(v_participant_count, 1))::integer
    );
  END IF;

  INSERT INTO public.contest_submissions (
    attempt_id, question_id, answer, is_correct, points, xp_awarded
  )
  VALUES (
    v_attempt_id, p_question_id, trim(p_answer), v_is_correct,
    v_xp_awarded, v_xp_awarded
  )
  ON CONFLICT (attempt_id, question_id) DO UPDATE
    SET answer = EXCLUDED.answer,
        is_correct = EXCLUDED.is_correct,
        points = EXCLUDED.points,
        xp_awarded = EXCLUDED.xp_awarded,
        submitted_at = now();

  IF v_is_correct THEN
    UPDATE public.profiles
    SET xp = xp + v_xp_awarded
    WHERE id = v_user_id
    RETURNING xp INTO v_total_xp;

    UPDATE public.contest_attempts
    SET score = score + v_xp_awarded
    WHERE id = v_attempt_id;
  ELSE
    SELECT profile.xp
    INTO v_total_xp
    FROM public.profiles AS profile
    WHERE profile.id = v_user_id;
  END IF;

  RETURN jsonb_build_object(
    'isCorrect', v_is_correct,
    'xpAwarded', v_xp_awarded,
    'totalXp', COALESCE(v_total_xp, 0),
    'correctCount', v_solved_count + CASE WHEN v_is_correct THEN 1 ELSE 0 END,
    'participantCount', v_participant_count,
    'currentXp', GREATEST(
      1,
      round(v_starting_xp * (v_participant_count - v_solved_count
        - CASE WHEN v_is_correct THEN 1 ELSE 0 END)::numeric
        / GREATEST(v_participant_count, 1))::integer
    )
  );
END;
$function$;
