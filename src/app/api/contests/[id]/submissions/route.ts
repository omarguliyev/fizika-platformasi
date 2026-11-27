import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createServiceClient } from "@/utils/supabase/service"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id: contestId } = await params
  const supabase = createClient(await cookies())
  const { data: attempts, error: attemptsError } = await supabase
    .from("contest_attempts")
    .select("id, user_id")
    .eq("contest_id", contestId)
  if (attemptsError) {
    console.error("Could not load contest participants for grading:", attemptsError)
    return NextResponse.json({ error: "İştirakçıları yükləmək olmadı." }, { status: 500 })
  }
  const attemptIds = (attempts ?? []).map((attempt) => attempt.id)
  if (!attemptIds.length) return NextResponse.json([])

  const { data: submissions, error: submissionsError } = await supabase
    .from("contest_submissions")
    .select("id, attempt_id, question_id, answer, points, status, is_practice, solution_images, rubric_scores, evaluator_comment, submitted_at, evaluated_at")
    .in("attempt_id", attemptIds)
    .order("submitted_at", { ascending: false })
  if (submissionsError) {
    console.error("Could not load contest submissions for grading:", submissionsError)
    return NextResponse.json({ error: "Cavab tarixçəsini yükləmək olmadı." }, { status: 500 })
  }
  if (!submissions?.length) return NextResponse.json([])

  const userIds = [...new Set((attempts ?? []).map((attempt) => attempt.user_id))]
  const questionIds = [...new Set(submissions.map((submission) => submission.question_id))]
  const [profilesResult, configsResult, questionsResult] = await Promise.all([
    supabase.from("profiles").select("id, username, display_name").in("id", userIds),
    supabase
      .from("contest_questions")
      .select("question_id, points, submission_type, grading_rubric")
      .eq("contest_id", contestId)
      .in("question_id", questionIds),
    supabase
      .from("questions")
      .select("id, title, statement")
      .in("id", questionIds),
  ])
  if (profilesResult.error || configsResult.error || questionsResult.error) {
    console.error(
      "Could not load grading metadata:",
      profilesResult.error ?? configsResult.error ?? questionsResult.error,
    )
    return NextResponse.json({ error: "Qiymətləndirmə məlumatlarını yükləmək olmadı." }, { status: 500 })
  }

  const profileById = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]))
  const attemptById = new Map((attempts ?? []).map((attempt) => [attempt.id, attempt]))
  const configByQuestion = new Map((configsResult.data ?? []).map((config) => [config.question_id, config]))
  const questionById = new Map((questionsResult.data ?? []).map((question) => [question.id, question]))
  const service = createServiceClient()
  const manualSubmissions = submissions.filter(
    (submission) =>
      !submission.is_practice &&
      configByQuestion.get(submission.question_id)?.submission_type === "solution_required",
  )
  const rows = await Promise.all(manualSubmissions.map(async (submission) => {
    const rawPaths = Array.isArray(submission.solution_images)
      ? submission.solution_images.filter((path): path is string => typeof path === "string")
      : []
    const signedImages = await Promise.all(rawPaths.map(async (path) => {
      const { data, error } = await service.storage
        .from("contest-solutions")
        .createSignedUrl(path, 300)
      if (error) {
        console.error("Could not sign contest solution image:", error)
        throw new Error("Həll şəkillərinə təhlükəsiz baxış linki yaratmaq olmadı.")
      }
      return data.signedUrl
    }))
    const attempt = attemptById.get(submission.attempt_id)
    const config = configByQuestion.get(submission.question_id)
    const question = questionById.get(submission.question_id)
    return {
      id: submission.id,
      questionId: submission.question_id,
      questionTitle: question?.title ?? "",
      statement: question?.statement ?? "",
      submissionType: config?.submission_type ?? "open_answer",
      pointsMaximum: config?.points ?? 0,
      rubric: config?.grading_rubric ?? [],
      answer: submission.answer,
      status: submission.status,
      points: submission.points,
      rubricScores: submission.rubric_scores,
      evaluatorComment: submission.evaluator_comment,
      submittedAt: submission.submitted_at,
      evaluatedAt: submission.evaluated_at,
      username: profileById.get(attempt?.user_id ?? "")?.username ?? "—",
      displayName: profileById.get(attempt?.user_id ?? "")?.display_name ?? null,
      images: signedImages,
    }
  }))
  return NextResponse.json(rows)
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id: contestId } = await params
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  if (
    typeof body !== "object" || body === null ||
    !("submissionId" in body) || typeof body.submissionId !== "string" ||
    !("rubricScores" in body) || !Array.isArray(body.rubricScores)
  ) {
    return NextResponse.json({ error: "Qiymətləndirmə məlumatları düzgün deyil." }, { status: 400 })
  }
  const comment =
    "comment" in body && typeof body.comment === "string" ? body.comment : ""
  const scores = body.rubricScores.filter(
    (score): score is { points: number } =>
      typeof score === "object" && score !== null &&
      "points" in score && typeof score.points === "number" &&
      Number.isInteger(score.points),
  )
  if (scores.length !== body.rubricScores.length || comment.length > 5000) {
    return NextResponse.json({ error: "Rubrika balları və şərh düzgün deyil." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: belongsToContest, error: lookupError } = await supabase
    .from("contest_submissions")
    .select("id, attempt:contest_attempts!inner(contest_id)")
    .eq("id", body.submissionId)
    .maybeSingle()
  if (lookupError) {
    console.error("Could not verify grading submission:", lookupError)
    return NextResponse.json({ error: "Göndərişi yoxlamaq olmadı." }, { status: 500 })
  }
  const attempt = Array.isArray(belongsToContest?.attempt)
    ? belongsToContest.attempt[0]
    : belongsToContest?.attempt
  if (!belongsToContest || attempt?.contest_id !== contestId) {
    return NextResponse.json({ error: "Göndəriş bu kontestə aid deyil." }, { status: 404 })
  }

  const { data, error } = await supabase.rpc("grade_contest_solution", {
    p_submission_id: body.submissionId,
    p_rubric_scores: scores,
    p_evaluator_comment: comment,
  })
  if (error) {
    if (error.message.includes("SCORE_EXCEEDS") || error.message.includes("INVALID_SCORE") ||
      error.message.includes("INVALID_RUBRIC") ||
      error.message.includes("RUBRIC_SCORE_COUNT_MISMATCH")) {
      return NextResponse.json({ error: "Rubrika balı icazə verilən həddi aşır və ya meyarlarla uyğun gəlmir." }, { status: 400 })
    }
    if (error.message.includes("ADMIN_REQUIRED")) {
      return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
    }
    if (error.message.includes("SUBMISSION_NOT_FOUND")) {
      return NextResponse.json({ error: "Göndəriş tapılmadı və ya artıq qiymətləndirilib." }, { status: 409 })
    }
    if (error.message.includes("CONTEST_RESULTS_FINALIZED")) {
      return NextResponse.json(
        { error: "Əvvəlcə kontest nəticələrini düzəliş üçün açın." },
        { status: 409 },
      )
    }
    if (error.message.includes("MANUAL_EVALUATION_REQUIRED")) {
      return NextResponse.json(
        { error: "Bu göndəriş əl ilə qiymətləndirmə tələb etmir." },
        { status: 400 },
      )
    }
    console.error("Could not grade contest solution:", error)
    return NextResponse.json({ error: "Həlli qiymətləndirmək olmadı." }, { status: 500 })
  }
  return NextResponse.json(data)
}
