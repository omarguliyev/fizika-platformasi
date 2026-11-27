DROP TRIGGER IF EXISTS contest_lifecycle_trigger ON public.contests;
DROP FUNCTION IF EXISTS public.publish_finished_contest_questions();