alter table public.questions
  drop constraint if exists questions_question_type_check;

alter table public.questions
  add constraint questions_question_type_check
  check (question_type in ('multiple_choice', 'multiple_select', 'written', 'numerical', 'mathematical'));

alter table public.question_solutions
  add column if not exists math_grading_mode text;

alter table public.question_solutions
  drop constraint if exists question_solutions_math_grading_mode_check;

alter table public.question_solutions
  add constraint question_solutions_math_grading_mode_check
  check (math_grading_mode is null or math_grading_mode in ('symbolic', 'numeric'));

alter table public.contest_questions
  drop constraint if exists contest_questions_submission_type_check;

alter table public.contest_questions
  add constraint contest_questions_submission_type_check
  check (submission_type in ('multiple_choice', 'multiple_select', 'open_answer', 'solution_required', 'math_expression'));

alter table public.contest_question_answer_keys
  add column if not exists math_grading_mode text;

alter table public.contest_question_answer_keys
  drop constraint if exists contest_question_answer_keys_math_grading_mode_check;

alter table public.contest_question_answer_keys
  add constraint contest_question_answer_keys_math_grading_mode_check
  check (math_grading_mode is null or math_grading_mode in ('symbolic', 'numeric'));

create or replace function public.submit_contest_math_answer(
  p_user_id uuid,
  p_contest_id uuid,
  p_question_id uuid,
  p_answer text,
  p_grading_answer text,
  p_request_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
  v_submission_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) is distinct from 'service_role' then
    raise exception 'SERVICE_ROLE_REQUIRED' using errcode = '42501';
  end if;
  if p_user_id is null
    or p_answer is null
    or length(trim(p_answer)) not between 1 and 2000
    or p_grading_answer is null
    or length(trim(p_grading_answer)) not between 1 and 2000
  then
    raise exception 'INVALID_ANSWER' using errcode = '22023';
  end if;

  perform set_config('request.jwt.claim.sub', p_user_id::text, true);

  v_result := public.submit_contest_answer(
    p_contest_id,
    p_question_id,
    trim(p_grading_answer),
    p_request_id
  );

  if v_result ->> 'isCorrect' = 'true'
    and trim(p_answer) is distinct from trim(p_grading_answer)
  then
    update public.contest_submissions as submission
    set answer = trim(p_answer)
    from public.contest_attempts as attempt
    where submission.attempt_id = attempt.id
      and attempt.user_id = p_user_id
      and attempt.contest_id = p_contest_id
      and submission.question_id = p_question_id
      and submission.request_id = p_request_id
      and not submission.is_practice
    returning submission.id into v_submission_id;

    if v_submission_id is null then
      raise exception 'MATH_SUBMISSION_NOT_FOUND' using errcode = 'P0002';
    end if;

    update public.contest_submission_history
    set answer = trim(p_answer)
    where submission_id = v_submission_id;
  end if;

  return v_result;
end;
$function$;

revoke all on function public.submit_contest_answer(uuid, uuid, text, text)
  from public, anon;
grant execute on function public.submit_contest_answer(uuid, uuid, text, text)
  to service_role;

revoke all on function public.submit_contest_math_answer(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_contest_math_answer(uuid, uuid, uuid, text, text, text)
  to service_role;
