import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  calculateContestAttemptPoints,
  calculateContestQuestionAwardedPoints,
  calculateContestQuestionPenaltyPoints,
  type ContestSubmissionScore,
} from "@/lib/contest-scoring"
import { sortContestQuestions } from "@/lib/contest-question-order"
import { getContestSolvePercent, getEffectiveContestStatus } from "@/lib/contests"
import { isContestFinalizationColumnsUnavailable } from "@/lib/contest-schema-errors"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

type RouteContext = { params: Promise<{ id: string }> }
type ContestSummarySubmission = ContestSubmissionScore & { xp_awarded: number }
type ContestQuestionStatsRow = {
  question_id: string
  correct_count: number | string
  written_count: number | string
  participant_count: number | string
}

function parseDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const supabase = createClient(await cookies())

  async function fetchContest(includeFinalizationFields: boolean) {
    const query = includeFinalizationFields
      ? supabase
          .from("contests")
          .select(
            "id, title, description, status, level, starts_at, ends_at, publish_to_problemset, progression_enabled, is_rated, awards_xp, finalized_at, finalization_status, finalization_error, contest_questions(id, question_id, starting_xp, points, order, submission_type, require_solution_images, max_solution_images, max_solution_image_bytes, question:questions(id, title, statement, image_url))",
          )
      : supabase
          .from("contests")
          .select(
            "id, title, description, status, level, starts_at, ends_at, publish_to_problemset, progression_enabled, is_rated, awards_xp, finalized_at, contest_questions(id, question_id, starting_xp, points, order, submission_type, require_solution_images, max_solution_images, max_solution_image_bytes, question:questions(id, title, statement, image_url))",
          )
    let filteredQuery = query.eq("id", id)
    if (!isAdmin) filteredQuery = filteredQuery.in("status", ["PUBLISHED", "COMPLETED"])
    return filteredQuery.maybeSingle()
  }

  let result = await fetchContest(true)
  if (isContestFinalizationColumnsUnavailable(result.error)) {
    console.warn(
      "Contest finalization columns are unavailable; loading contest without finalization details.",
    )
    result = await fetchContest(false)
  }
  const { data: contest, error } = result
  if (error) {
    console.error("Error fetching contest:", error)
    return NextResponse.json({ error: "Kontesti yükləmək olmadı." }, { status: 500 })
  }
  if (!contest) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })

  let participantCount = 0
  const { data: contestStats, error: statsError } = await supabase.rpc(
    "get_contest_stats",
    { p_contest_ids: [id] },
  )
  if (statsError) {
    console.error("Error fetching contest statistics:", statsError)
    return NextResponse.json(
      { error: "Kontest statistikalarını yükləmək olmadı." },
      { status: 500 },
    )
  }
  participantCount = Number(contestStats?.[0]?.participant_count ?? 0)

  const questionStatsResult = await supabase.rpc("get_contest_question_progress_stats", {
    p_contest_id: id,
  })
  if (questionStatsResult.error) {
    console.error("Error fetching contest question statistics:", questionStatsResult.error)
    return NextResponse.json(
      { error: "Sual statistikalarını yükləmək olmadı." },
      { status: 500 },
    )
  }
  const questionStats = new Map<string, { correctCount: number; writtenCount: number }>()
  for (const row of (questionStatsResult.data ?? []) as ContestQuestionStatsRow[]) {
    questionStats.set(row.question_id, {
      correctCount: Number(row.correct_count),
      writtenCount: Number(row.written_count),
    })
  }

  let attemptId: string | null = null
  let myResult: Record<string, unknown> | null = null
  let pendingEvaluationCount = 0
  if (session?.user.role === "user") {
    const { data: attempt, error: attemptError } = await supabase
      .from("contest_attempts")
      .select("id")
      .eq("contest_id", id)
      .eq("user_id", session.user.id)
      .maybeSingle()
    if (attemptError) {
      console.error("Error fetching contest enrollment:", attemptError)
      return NextResponse.json(
        { error: "Kontestə qoşulma vəziyyətini yoxlamaq olmadı." },
        { status: 500 },
      )
    }
    attemptId = attempt?.id ?? null
    if (contest.finalized_at) {
      const { data: reward, error: rewardError } = await supabase
        .from("contest_rewards")
        .select(
          "rating_division, final_points, max_points, final_rank, rating_before, rating_change, rating_after, xp_awarded, finalized_at",
        )
        .eq("contest_id", id)
        .eq("user_id", session.user.id)
        .maybeSingle()
      if (rewardError) {
        console.error("Error fetching contest reward:", rewardError)
        return NextResponse.json(
          { error: "Kontest nəticəsini yükləmək olmadı." },
          { status: 500 },
        )
      }
      myResult = reward
        ? {
            ratingDivision: reward.rating_division,
            finalPoints: reward.final_points,
            maxPoints: reward.max_points,
            finalRank: reward.final_rank,
            ratingBefore: reward.rating_before,
            ratingChange: reward.rating_change,
            ratingAfter: reward.rating_after,
            xpAwarded: reward.xp_awarded,
            finalizedAt: reward.finalized_at,
          }
        : null
    }
  }

  let submissionsByQuestion = new Map<string, ContestSummarySubmission[]>()
  let submissionsForScoring: ContestSummarySubmission[] = []
  const awardedPointsByQuestion = new Map<string, number>()
  if (attemptId) {
    submissionsForScoring = []
    for (let offset = 0; ; offset += 500) {
      const { data: submissions, error: submissionsError } = await supabase
        .from("contest_submissions")
        .select("id, question_id, is_correct, is_practice, status, xp_awarded, points, wrong_attempts, submitted_at, request_id")
        .eq("attempt_id", attemptId)
        .order("submitted_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + 499)
      if (submissionsError) {
        console.error("Error fetching contest submissions:", submissionsError)
        return NextResponse.json(
          { error: "Cavab tarixçəsini yükləmək olmadı." },
          { status: 500 },
        )
      }
      const rows = submissions ?? []
      submissionsForScoring.push(...rows)
      if (rows.length < 500) break
    }

    submissionsByQuestion = new Map()
    for (const submission of submissionsForScoring) {
      const history = submissionsByQuestion.get(submission.question_id) ?? []
      history.push(submission)
      submissionsByQuestion.set(submission.question_id, history)
    }
    pendingEvaluationCount = submissionsForScoring.filter(
      (submission) =>
        !submission.is_practice &&
        (submission.status === "submitted" || submission.status === "under_review"),
    ).length

    const correctlySolvedQuestions = contest.contest_questions.filter(
        (question) =>
          question.submission_type !== "solution_required" &&
          (submissionsByQuestion.get(question.question_id) ?? []).some(
            (submission) =>
              submission.status === "evaluated" &&
              submission.is_correct &&
              !submission.is_practice,
          ),
    )
    if (correctlySolvedQuestions.length && session?.user.role === "user") {
        const service = createServiceClient()
        const awardResults = await Promise.all(
          correctlySolvedQuestions.map(async (question) => ({
            questionId: question.question_id,
            result: await service.rpc("contest_award_dynamic_cp", {
              p_contest_id: id,
              p_question_id: question.question_id,
              p_solver_id: session.user.id,
            }),
          })),
        )
        for (const { questionId, result } of awardResults) {
          if (result.error) {
            console.error("Could not load the participant's contest CP award:", result.error)
            return NextResponse.json(
              { error: "Kontest sualının CP nəticəsini yükləmək olmadı." },
              { status: 500 },
            )
          }
          if (
            typeof result.data !== "number" ||
            !Number.isSafeInteger(result.data) ||
            result.data < 0
          ) {
            console.error("Contest CP award RPC returned an invalid score:", {
              questionId,
              awardedPoints: result.data,
            })
            return NextResponse.json(
              { error: "Kontest sualının CP nəticəsi düzgün deyil." },
              { status: 500 },
            )
          }
          awardedPointsByQuestion.set(questionId, result.data)
        }
    }
  }

  if (myResult && attemptId) {
    const finalPoints = calculateContestAttemptPoints(
      contest.contest_questions.map((question) => ({
        question_id: question.question_id,
        submission_type: question.submission_type,
        maximum_points: Math.max(0, question.points),
      })),
      submissionsForScoring,
      awardedPointsByQuestion,
    )
    const maxPoints = contest.contest_questions.reduce(
      (total, question) => total + Math.max(0, question.points),
      0,
    )
    myResult = { ...myResult, finalPoints: Math.max(0, finalPoints), maxPoints }
  }

  return NextResponse.json({
    id: contest.id,
    title: contest.title,
    description: contest.description,
    status: contest.status,
    effectiveStatus: getEffectiveContestStatus(
      contest.status,
      contest.starts_at,
      contest.ends_at,
    ),
    level: contest.level,
    startsAt: contest.starts_at,
    endsAt: contest.ends_at,
    publishToProblemset: isAdmin ? contest.publish_to_problemset : undefined,
    progressionEnabled: contest.progression_enabled,
    isRated: contest.is_rated,
    awardsXp: contest.awards_xp,
    finalizedAt: contest.finalized_at,
    finalizationStatus:
      ("finalization_status" in contest && contest.finalization_status) ||
      (contest.finalized_at ? "FINALIZED" : "NOT_STARTED"),
    finalizationError:
      isAdmin && "finalization_error" in contest
        ? contest.finalization_error
        : undefined,
    myResult,
    pendingEvaluationCount,
    participantCount,
    enrolled: Boolean(attemptId),
    questions: sortContestQuestions(contest.contest_questions).map((item) => {
      const questionProgress = questionStats.get(item.question_id)
      const correctCount = questionProgress?.correctCount ?? 0
      const writtenCount = questionProgress?.writtenCount ?? 0
      const question = Array.isArray(item.question)
        ? item.question[0]
        : item.question
      const questionSubmissions = submissionsByQuestion.get(item.question_id) ?? []
      const submission = questionSubmissions[questionSubmissions.length - 1]
      const maxPoints = Math.max(0, item.points)
      const submissionPoints = calculateContestQuestionAwardedPoints(
        item.question_id,
        item.submission_type,
        questionSubmissions,
        maxPoints,
      )
      const accurateSubmissionPoints =
        awardedPointsByQuestion.get(item.question_id) ?? submissionPoints
      const submissionPointsAwarded =
        !submission || submission.is_practice || submission.status !== "evaluated"
          ? 0
          : item.submission_type === "solution_required"
            ? submission.points
            : submission.is_correct
              ? accurateSubmissionPoints
              : -100
      return {
        id: item.question_id,
        title: question?.title ?? "",
        statement: question?.statement ?? "",
        imageUrl: question?.image_url ?? null,
        startingXp: item.starting_xp,
        order: item.order,
        correctCount,
        writtenCount,
        participantCount,
        solvedPercent: getContestSolvePercent(correctCount, participantCount),
        currentPoints: item.points,
        solved: submission?.is_correct === true ||
          submission?.status === "submitted" ||
          submission?.status === "under_review" ||
          submission?.status === "rejected",
        xpAwarded: submission?.xp_awarded ?? 0,
        submissionPenaltyPoints: calculateContestQuestionPenaltyPoints(
          item.question_id,
          item.submission_type,
          questionSubmissions,
        ),
        submissionPoints: accurateSubmissionPoints,
        submissionPointsAwarded,
        submissionStatus: submission?.status ?? null,
        submissionIsCorrect: submission?.is_correct ?? null,
        submissionRequestId: submission?.request_id ?? null,
      }
    }),
  })
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  const data = body as Record<string, unknown>
  const title = typeof data.title === "string" ? data.title.trim() : ""
  const description =
    typeof data.description === "string" ? data.description.trim() : ""
  const level = typeof data.level === "string" ? data.level : ""
  const publishToProblemset =
    typeof data.publishToProblemset === "boolean" ? data.publishToProblemset : undefined
  const progressionEnabled =
    typeof data.progressionEnabled === "boolean" ? data.progressionEnabled : undefined
  const isRated = typeof data.isRated === "boolean" ? data.isRated : undefined
  const awardsXp = typeof data.awardsXp === "boolean" ? data.awardsXp : undefined
  const startsAt = parseDate(data.startsAt)
  const endsAt = parseDate(data.endsAt)
  const status = data.status

  if (
    !title ||
    title.length > 120 ||
    description.length > 5000 ||
    (status !== "DRAFT" && status !== "PUBLISHED")
  ) {
    return NextResponse.json(
      { error: "Kontest adı və statusu düzgün daxil edin." },
      { status: 400 },
    )
  }
  if (
    (data.progressionEnabled !== undefined && progressionEnabled === undefined) ||
    (data.isRated !== undefined && isRated === undefined) ||
    (data.awardsXp !== undefined && awardsXp === undefined) ||
    (data.publishToProblemset !== undefined && publishToProblemset === undefined)
  ) {
    return NextResponse.json(
      { error: "Kontest mükafat və Problemset ayarları düzgün deyil." },
      { status: 400 },
    )
  }
  if (level && !["JUNIOR", "SENIOR", "BOTH"].includes(level)) {
    return NextResponse.json(
      { error: "Səviyyə JUNIOR, SENIOR və ya BOTH olmalıdır." },
      { status: 400 },
    )
  }
  if (!level) {
    return NextResponse.json(
      { error: "Səviyyə tələb olunur (JUNIOR, SENIOR və ya BOTH)." },
      { status: 400 },
    )
  }
  if ((data.startsAt && !startsAt) || (data.endsAt && !endsAt)) {
    return NextResponse.json(
      { error: "Başlama və bitmə vaxtını düzgün daxil edin." },
      { status: 400 },
    )
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    return NextResponse.json(
      { error: "Bitmə vaxtı başlanğıcdan sonra olmalıdır." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  if (status === "PUBLISHED") {
    const { count, error: countError } = await supabase
      .from("contest_questions")
      .select("id", { count: "exact", head: true })
      .eq("contest_id", id)
    if (countError) {
      console.error("Error checking contest questions:", countError)
      return NextResponse.json(
        { error: "Kontest suallarını yoxlamaq olmadı." },
        { status: 500 },
      )
    }
    if (!count) {
      return NextResponse.json(
        { error: "Dərc etməzdən əvvəl kontestə ən azı bir sual əlavə edin." },
        { status: 400 },
      )
    }
  }
  if (status === "DRAFT") {
    const { count, error: attemptsError } = await supabase
      .from("contest_attempts")
      .select("id", { count: "exact", head: true })
      .eq("contest_id", id)
    if (attemptsError) {
      console.error("Error checking contest attempts before changing status:", attemptsError)
      return NextResponse.json(
        { error: "İştirak tarixçəsini yoxlamaq olmadı." },
        { status: 500 },
      )
    }
    if (count) {
      return NextResponse.json(
        { error: "İştirakçıları olan kontest layihə vəziyyətinə qaytarıla bilməz." },
        { status: 409 },
      )
    }
  }

  const updateData: Record<string, unknown> = {
    title,
    description: description || null,
    level,
    starts_at: startsAt || null,
    ends_at: endsAt || null,
    status,
  }
  if (publishToProblemset !== undefined) {
    updateData.publish_to_problemset = publishToProblemset
  }
  if (progressionEnabled !== undefined) {
    updateData.progression_enabled = progressionEnabled
  }
  if (isRated !== undefined) updateData.is_rated = isRated
  if (awardsXp !== undefined) updateData.awards_xp = awardsXp
  const { data: updated, error } = await supabase
    .from("contests")
    .update(updateData)
    .eq("id", id)
    .select(
      "id, title, level, status, publish_to_problemset, progression_enabled, is_rated, awards_xp, finalized_at",
    )
    .maybeSingle()
  if (error) {
    console.error("Error updating contest:", error)
    if (error.message.includes("CONTEST_REWARD_SETTINGS_LOCKED")) {
      return NextResponse.json(
        { error: "İştirak başlayan kontestin reytinq və XP ayarları dəyişdirilə bilməz." },
        { status: 409 },
      )
    }
    return NextResponse.json({ error: "Kontesti yeniləmək olmadı." }, { status: 500 })
  }
  if (!updated) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  return NextResponse.json({
    id: updated.id,
    title: updated.title,
    level: updated.level,
    status: updated.status,
    publishToProblemset: updated.publish_to_problemset,
    progressionEnabled: updated.progression_enabled,
    isRated: updated.is_rated,
    awardsXp: updated.awards_xp,
    finalizedAt: updated.finalized_at,
  })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id } = await params
  const serviceClient = createServiceClient()
  const { data: contest, error: contestError } = await serviceClient
    .from("contests")
    .select("id, status, starts_at, ends_at")
    .eq("id", id)
    .maybeSingle()
  if (contestError) {
    console.error("Error checking contest before deletion:", contestError)
    return NextResponse.json({ error: "Kontesti yoxlamaq olmadı." }, { status: 500 })
  }
  if (!contest) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  const isFinished =
    contest.status === "COMPLETED" ||
    getEffectiveContestStatus(contest.status, contest.starts_at, contest.ends_at) ===
      "FINISHED"
  if (contest.status !== "DRAFT" && !isFinished) {
    return NextResponse.json(
      { error: "Yalnız qaralama və ya bitmiş kontest silinə bilər." },
      { status: 409 },
    )
  }

  const solutionImagePaths: string[] = []
  if (!isFinished) {
    const { count, error: attemptsError } = await serviceClient
      .from("contest_attempts")
      .select("id", { count: "exact", head: true })
      .eq("contest_id", id)
    if (attemptsError) {
      console.error("Error checking contest attempts:", attemptsError)
      return NextResponse.json(
        { error: "İştirak məlumatlarını yoxlamaq olmadı." },
        { status: 500 },
      )
    }
    if (count) {
      return NextResponse.json(
        { error: "İştirak tarixçəsi olan qaralama kontest silinə bilməz." },
        { status: 409 },
      )
    }
  } else {
    const pageSize = 1000
    for (const table of ["contest_submissions", "contest_submission_history"] as const) {
      for (let offset = 0; ; offset += pageSize) {
        const { data: submissions, error: submissionsError } = await serviceClient
          .from(table)
          .select("solution_images, attempt:contest_attempts!inner(contest_id)")
          .eq("attempt.contest_id", id)
          .range(offset, offset + pageSize - 1)
        if (submissionsError) {
          console.error(`Error collecting ${table} images before contest deletion:`, submissionsError)
          return NextResponse.json(
            { error: "Kontest həll şəkillərini yoxlamaq olmadı." },
            { status: 500 },
          )
        }
        for (const submission of submissions ?? []) {
          if (Array.isArray(submission.solution_images)) {
            solutionImagePaths.push(
              ...submission.solution_images.filter((path): path is string => typeof path === "string"),
            )
          }
        }
        if ((submissions ?? []).length < pageSize) break
      }
    }
  }

  const migrationRequiredMessage =
    "20261113123000_contest_cascade_on_delete.sql migration-ını Supabase verilənlər bazasında tətbiq edin."
  if (isFinished) {
    for (const table of [
      "contest_reward_correction_log",
      "contest_reward_xp_ledger",
      "contest_rewards",
    ] as const) {
      const { error: historyError } = await serviceClient
        .from(table)
        .delete()
        .eq("contest_id", id)
      if (historyError) {
        console.error(`Error deleting ${table} before contest deletion:`, historyError)
        return NextResponse.json(
          {
            error:
              historyError.code === "42501"
                ? migrationRequiredMessage
                : "Kontest reytinq tarixçəsini silmək olmadı.",
          },
          { status: 500 },
        )
      }
    }
  }

  const { error } = await serviceClient.from("contests").delete().eq("id", id)
  if (error) {
    console.error("Error deleting contest:", error)
    return NextResponse.json(
      {
        error:
          error.code === "23503"
            ? migrationRequiredMessage
            : "Kontesti silmək olmadı.",
      },
      { status: 500 },
    )
  }

  if (solutionImagePaths.length) {
    const { error: storageError } = await serviceClient.storage
      .from("contest-solutions").remove([...new Set(solutionImagePaths)])
    if (storageError) {
      console.error("Contest was deleted but solution images could not be removed:", storageError)
      return NextResponse.json({
        success: true,
        warning: "Kontest silindi, lakin həll şəkillərinin bir hissəsini yaddaşdan silmək olmadı.",
      })
    }
  }
  return NextResponse.json({ success: true })
}
