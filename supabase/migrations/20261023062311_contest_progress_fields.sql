ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS xp integer NOT NULL DEFAULT 0
  CHECK (xp >= 0);

DROP POLICY IF EXISTS "Users can update their own profile without changing role"
  ON public.profiles;
CREATE POLICY "Users can update profile metadata without changing role or XP"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK (
    (SELECT auth.uid()) = id
    AND role = (
      SELECT profile.role
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
    AND xp = (
      SELECT profile.xp
      FROM public.profiles AS profile
      WHERE profile.id = (SELECT auth.uid())
    )
  );

REVOKE UPDATE ON TABLE public.profiles FROM authenticated;
GRANT UPDATE (username, display_name, avatar_url, level, updated_at)
  ON TABLE public.profiles TO authenticated;

ALTER TABLE public.contest_questions
  ADD COLUMN IF NOT EXISTS starting_xp integer NOT NULL DEFAULT 1
  CHECK (starting_xp > 0);

ALTER TABLE public.question_solutions
  ADD COLUMN IF NOT EXISTS accepted_answers text,
  ADD COLUMN IF NOT EXISTS tolerance numeric
  CHECK (tolerance IS NULL OR tolerance >= 0);

ALTER TABLE public.contest_submissions
  ADD COLUMN IF NOT EXISTS xp_awarded integer NOT NULL DEFAULT 0
  CHECK (xp_awarded >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS contest_attempts_one_active_per_user
  ON public.contest_attempts (user_id, contest_id)
  WHERE status = 'in_progress';

REVOKE ALL ON TABLE public.contest_attempts, public.contest_submissions
  FROM anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.contest_attempts TO authenticated;
GRANT SELECT ON TABLE public.contest_submissions TO authenticated;

DROP POLICY IF EXISTS "Published questions are viewable by everyone"
  ON public.questions;
DROP POLICY IF EXISTS "Authenticated users can read published questions"
  ON public.questions;
CREATE POLICY "Published questions and contest questions are viewable"
  ON public.questions FOR SELECT
  USING (
    is_published = true
    OR EXISTS (
      SELECT 1
      FROM public.contest_questions AS contest_question
      JOIN public.contests AS contest
        ON contest.id = contest_question.contest_id
      WHERE contest_question.question_id = questions.id
        AND contest.status = 'PUBLISHED'
    )
  );

DROP POLICY IF EXISTS "Contest questions are viewable by everyone"
  ON public.contest_questions;
CREATE POLICY "Published contest questions are viewable"
  ON public.contest_questions FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.contests AS contest
      WHERE contest.id = contest_id
        AND contest.status = 'PUBLISHED'
    )
    OR public.is_admin()
  );

CREATE OR REPLACE FUNCTION public.get_contest_stats(p_contest_ids uuid[])
RETURNS TABLE (
  contest_id uuid,
  question_count bigint,
  participant_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT contest.id,
         count(DISTINCT contest_question.id),
         count(DISTINCT attempt.id)
  FROM public.contests AS contest
  LEFT JOIN public.contest_questions AS contest_question
    ON contest_question.contest_id = contest.id
  LEFT JOIN public.contest_attempts AS attempt
    ON attempt.contest_id = contest.id
  WHERE contest.id = ANY (p_contest_ids)
    AND (
      contest.status = 'PUBLISHED'
      OR ((SELECT auth.uid()) IS NOT NULL AND public.is_admin())
    )
  GROUP BY contest.id;
$function$;

CREATE OR REPLACE FUNCTION public.get_contest_question_stats(p_contest_id uuid)
RETURNS TABLE (
  question_id uuid,
  correct_count bigint,
  participant_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT contest_question.question_id,
         count(submission.id) FILTER (WHERE submission.is_correct = true),
         count(DISTINCT attempt.id)
  FROM public.contest_questions AS contest_question
  JOIN public.contests AS contest
    ON contest.id = contest_question.contest_id
  LEFT JOIN public.contest_attempts AS attempt
    ON attempt.contest_id = contest.id
  LEFT JOIN public.contest_submissions AS submission
    ON submission.attempt_id = attempt.id
    AND submission.question_id = contest_question.question_id
  WHERE contest.id = p_contest_id
    AND (
      contest.status = 'PUBLISHED'
      OR ((SELECT auth.uid()) IS NOT NULL AND public.is_admin())
    )
  GROUP BY contest_question.question_id;
$function$;

DROP POLICY IF EXISTS "Users can manage their own contest attempts"
  ON public.contest_attempts;

CREATE POLICY "Users can read their own contest attempts"
  ON public.contest_attempts FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can enroll in published contests"
  ON public.contest_attempts FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND status = 'in_progress'
    AND completed_at IS NULL
    AND score = 0
    AND max_score = 0
    AND EXISTS (
      SELECT 1
      FROM public.contests AS contest
      WHERE contest.id = contest_id
        AND contest.status = 'PUBLISHED'
    )
  );

DROP POLICY IF EXISTS "Users can manage submissions for their own attempts"
  ON public.contest_submissions;

CREATE POLICY "Users can read submissions for their own attempts"
  ON public.contest_submissions FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.contest_attempts AS attempt
      WHERE attempt.id = attempt_id
        AND attempt.user_id = (SELECT auth.uid())
    )
  );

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
         solution.tolerance
  INTO v_starting_xp, v_accepted_answers, v_tolerance
  FROM public.contest_questions AS contest_question
  JOIN public.question_solutions AS solution
    ON solution.question_id = contest_question.question_id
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

REVOKE ALL ON FUNCTION public.submit_contest_answer(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_contest_answer(uuid, uuid, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.get_contest_stats(uuid[])
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_contest_question_stats(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_contest_stats(uuid[])
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_contest_question_stats(uuid)
  TO anon, authenticated;