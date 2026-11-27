import { notFound } from "next/navigation"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { ContestRoom } from "@/components/ContestRoom"
import { getContestSolvePercent } from "@/lib/contests"
import {
  calculateContestAttemptPoints,
  calculateContestQuestionAwardedPoints,
  calculateContestQuestionPenaltyPoints,
  type ContestSubmissionScore,
} from "@/lib/contest-scoring"
import { sortContestQuestions } from "@/lib/contest-question-order"
import { PageShell } from "@/components/layout/page-shell"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

type ContestQuestionStatsRow = {
  question_id: string
  correct_count: number | string
  written_count: number | string
  participant_count: number | string
}

type ContestSubmissionView = {
  xpAwarded: number
  status: string
  points: number
  images: string[]
  isCorrect: boolean
  isPractice: boolean
}

export default async function ContestPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ problem?: string | string[] }>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const supabase = createClient(await cookies())
  let contestQuery = supabase
    .from("contests")
    .select(
      "id, title, description, status, starts_at, ends_at, finalized_at, finalization_status, progression_enabled, contest_questions(id, question_id, starting_xp, points, order, submission_type, require_solution_images, max_solution_images, max_solution_image_bytes, question:questions(id, title, statement, image_url, difficulty))",
    )
    .eq("id", id)
  if (!isAdmin) contestQuery = contestQuery.in("status", ["PUBLISHED", "COMPLETED"])

  const { data: contest, error } = await contestQuery.maybeSingle()
  if (error) {
    console.error("Error loading contest page:", error)
    throw new Error("Kontesti yükləmək olmadı.")
  }
  if (!contest) notFound()

  const statsResult = await supabase.rpc("get_contest_stats", {
    p_contest_ids: [id],
  })
  if (statsResult.error) {
    console.error("Error loading contest statistics:", statsResult.error)
    throw new Error("Kontest statistikalarını yükləmək olmadı.")
  }
  const participantCount = Number(statsResult.data?.[0]?.participant_count ?? 0)

  let attempt: { id: string; status: string } | null = null
  if (session?.user.role === "user") {
    const { data: userAttempt, error: attemptError } = await supabase
      .from("contest_attempts")
      .select("id, status")
      .eq("contest_id", id)
      .eq("user_id", session.user.id)
      .maybeSingle()
    if (attemptError) {
      console.error("Error loading current contest attempt:", attemptError)
      throw new Error("Kontestə qoşulma vəziyyətini yoxlamaq olmadı.")
    }
    attempt = userAttempt
  }

  const questionStatsResult = await supabase.rpc("get_contest_question_progress_stats", {
    p_contest_id: id,
  })
  if (questionStatsResult.error) {
    console.error("Error loading contest question statistics:", questionStatsResult.error)
    throw new Error("Sual statistikalarını yükləmək olmadı.")
  }
  const questionStats = new Map<string, { correctCount: number; writtenCount: number }>()
  for (const item of (questionStatsResult.data ?? []) as ContestQuestionStatsRow[]) {
    questionStats.set(item.question_id, {
      correctCount: Number(item.correct_count),
      writtenCount: Number(item.written_count),
    })
  }

  let enrolled = false
  let myResult: {
    ratingDivision: "JUNIOR" | "SENIOR" | null
    finalPoints: number
    maxPoints: number
    finalRank: number
    ratingBefore: number | null
    ratingChange: number
    ratingAfter: number | null
    xpAwarded: number
  } | null = null
  const submissionsByQuestion = new Map<string, ContestSubmissionView>()
  const solvedSubmissionsByQuestion = new Map<string, ContestSubmissionView>()
  const practiceSolvedSubmissionsByQuestion = new Map<string, ContestSubmissionView>()
  let submissionsForScoring: ContestSubmissionScore[] = []
  const awardedPointsByQuestion = new Map<string, number>()
  const solvedQuestionIds = new Set<string>()
  let pendingEvaluationCount = 0
  let currentScore = 0
  const questions = sortContestQuestions(contest.contest_questions)
  const questionIds = questions.map((item) => item.question_id)
  const choicesByQuestion = new Map<string, { id: string; text: string }[]>()
  const serverNow = new Date().toISOString()
  const contestFinished =
    contest.status === "COMPLETED" ||
    Boolean(contest.finalized_at) ||
    (contest.ends_at !== null && Date.parse(contest.ends_at) < Date.parse(serverNow))
  const canLoadChoices =
    isAdmin ||
    (session?.user.role === "user" &&
      (contestFinished ||
        (contest.status === "PUBLISHED" && attempt?.status === "in_progress")))
  if (questionIds.length && canLoadChoices) {
    const { data: choices, error: choicesError } = await supabase
      .from("contest_question_choices")
      .select("id, question_id, text, order")
      .eq("contest_id", id)
      .in("question_id", questionIds)
      .order("order", { ascending: true })
    if (choicesError) {
      console.error("Error loading contest answer choices:", choicesError)
      throw new Error("Kontest cavab variantlarını yükləmək olmadı.")
    }
    for (const choice of choices ?? []) {
      const current = choicesByQuestion.get(choice.question_id) ?? []
      current.push({ id: choice.id, text: choice.text })
      choicesByQuestion.set(choice.question_id, current)
    }
  }
  if (session?.user.role === "user") {
    enrolled = Boolean(attempt)

    if (contest.finalized_at) {
      const { data: reward, error: rewardError } = await supabase
        .from("contest_rewards")
        .select(
          "rating_division, final_points, max_points, final_rank, rating_before, rating_change, rating_after, xp_awarded",
        )
        .eq("contest_id", id)
        .eq("user_id", session.user.id)
        .maybeSingle()
      if (rewardError) {
        console.error("Error loading contest reward:", rewardError)
        throw new Error("Kontest nəticəsini yükləmək olmadı.")
      }
      if (reward) {
        myResult = {
          ratingDivision: reward.rating_division,
          finalPoints: reward.final_points,
          maxPoints: reward.max_points,
          finalRank: reward.final_rank,
          ratingBefore: reward.rating_before,
          ratingChange: reward.rating_change,
          ratingAfter: reward.rating_after,
          xpAwarded: reward.xp_awarded,
        }
      }
    }

    if (attempt) {
      const submissions: {
        id: string
        question_id: string
        xp_awarded: number
        status: string
        points: number
        wrong_attempts: number
        solution_images: unknown
        is_correct: boolean
        is_practice: boolean
        submitted_at: string
        request_id: string | null
      }[] = []
      const submissionPageSize = 500
      for (let offset = 0; ; offset += submissionPageSize) {
        const { data: page, error: submissionsError } = await supabase
          .from("contest_submissions")
          .select("id, question_id, xp_awarded, status, points, wrong_attempts, solution_images, is_correct, is_practice, submitted_at, request_id")
          .eq("attempt_id", attempt.id)
          .order("submitted_at", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + submissionPageSize - 1)
        if (submissionsError) {
          console.error("Error loading contest submissions:", submissionsError)
          throw new Error("Cavab tarixçəsini yükləmək olmadı.")
        }
        const rows = page ?? []
        submissions.push(...rows)
        if (rows.length < submissionPageSize) break
      }
      pendingEvaluationCount = submissions.filter(
        (submission) =>
          !submission.is_practice &&
          (submission.status === "submitted" || submission.status === "under_review"),
      ).length
      submissionsForScoring = submissions
      const currentUserId =
        session?.user.role === "user" ? session.user.id : null
      const correctlySolvedQuestions = questions.filter(
        (question) =>
          question.submission_type !== "solution_required" &&
          submissions.some(
            (submission) =>
              submission.question_id === question.question_id &&
              submission.status === "evaluated" &&
              submission.is_correct &&
              !submission.is_practice,
          ),
      )
      if (correctlySolvedQuestions.length) {
        if (!currentUserId) {
          throw new Error("Kontest CP nəticəsini yükləmək üçün istifadəçi tapılmadı.")
        }
        const service = createServiceClient()
        const awardResults = await Promise.all(
          correctlySolvedQuestions.map(async (question) => ({
            questionId: question.question_id,
            result: await service.rpc("contest_award_dynamic_cp", {
              p_contest_id: id,
              p_question_id: question.question_id,
              p_solver_id: currentUserId,
            }),
          })),
        )
        for (const { questionId, result } of awardResults) {
          if (result.error) {
            console.error("Could not load the participant's contest CP award:", result.error)
            throw new Error("Kontest sualının CP nəticəsini yükləmək olmadı.")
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
            throw new Error("Kontest sualının CP nəticəsi düzgün deyil.")
          }
          awardedPointsByQuestion.set(questionId, result.data)
        }
      }
      for (const item of submissions) {
        if (item.is_correct) solvedQuestionIds.add(item.question_id)
        const keepLatest = !submissionsByQuestion.has(item.question_id)
        const keepSolved = item.is_correct && !item.is_practice &&
          !solvedSubmissionsByQuestion.has(item.question_id)
        const keepPracticeSolved = item.is_correct && item.is_practice &&
          !practiceSolvedSubmissionsByQuestion.has(item.question_id)
        if (!keepLatest && !keepSolved && !keepPracticeSolved) continue
        const paths = Array.isArray(item.solution_images)
          ? item.solution_images.filter((path): path is string => typeof path === "string")
          : []
        const images = await Promise.all(paths.map(async (path) => {
          const { data, error: imageError } = await supabase.storage
            .from("contest-solutions")
            .createSignedUrl(path, 300)
          if (imageError) {
            console.error("Error signing student's contest solution image:", imageError)
            throw new Error("Göndərilmiş həll şəkillərini yükləmək olmadı.")
          }
          return data.signedUrl
        }))
        const submission = {
          xpAwarded: item.xp_awarded,
          status: item.status,
          points: item.points,
          images,
          isCorrect: item.is_correct,
          isPractice: item.is_practice,
        }
        if (keepLatest) submissionsByQuestion.set(item.question_id, submission)
        if (keepSolved) solvedSubmissionsByQuestion.set(item.question_id, submission)
        if (keepPracticeSolved) {
          practiceSolvedSubmissionsByQuestion.set(item.question_id, submission)
        }
      }
      currentScore = calculateContestAttemptPoints(
        questions.map((question) => ({
          question_id: question.question_id,
          submission_type: question.submission_type,
          maximum_points: question.points,
        })),
        submissions,
        awardedPointsByQuestion,
      )
      if (myResult) {
        myResult = {
          ...myResult,
          finalPoints: Math.max(0, currentScore),
          maxPoints: questions.reduce(
            (total, question) => total + Math.max(0, question.points),
            0,
          ),
        }
      }
    }
  }

  const initialContest = {
    id: contest.id,
    title: contest.title,
    description: contest.description,
    status: contest.status,
    serverNow,
    startsAt: contest.starts_at,
    endsAt: contest.ends_at,
    finalizedAt: contest.finalized_at,
    finalizationStatus: contest.finalization_status,
    progressionEnabled: contest.progression_enabled,
    pendingEvaluationCount,
    participantCount,
    enrolled,
    currentScore,
    myResult,
    canEnroll: session?.user.role === "user",
    isSignedIn: Boolean(session?.user),
    questions: questions.map((item) => {
      const questionProgress = questionStats.get(item.question_id)
      const correctCount = questionProgress?.correctCount ?? 0
      const writtenCount = questionProgress?.writtenCount ?? 0
      const question = Array.isArray(item.question)
        ? item.question[0]
        : item.question
      const submission =
        solvedSubmissionsByQuestion.get(item.question_id) ??
        practiceSolvedSubmissionsByQuestion.get(item.question_id) ??
        submissionsByQuestion.get(item.question_id)
      return {
        id: item.question_id,
        title: question?.title ?? "",
        statement: question?.statement ?? "",
        imageUrl: question?.image_url ?? null,
        difficulty: question?.difficulty ?? null,
        startingXp: item.starting_xp,
        points: item.points,
        submissionType: item.submission_type,
        requireSolutionImages: item.require_solution_images,
        maxSolutionImages: item.max_solution_images,
        maxSolutionImageBytes: item.max_solution_image_bytes,
        choices: choicesByQuestion.get(item.question_id) ?? [],
        correctCount,
        writtenCount,
        solvedPercent: getContestSolvePercent(correctCount, participantCount),
        currentPoints: item.points,
        solved: solvedQuestionIds.has(item.question_id),
        xpAwarded: submission?.xpAwarded ?? 0,
        submissionStatus: submission?.status ?? null,
        submissionIsCorrect: submission?.isCorrect ?? null,
        submissionIsPractice: submission?.isPractice ?? false,
        submissionPoints:
          awardedPointsByQuestion.get(item.question_id) ??
          calculateContestQuestionAwardedPoints(
            item.question_id,
            item.submission_type,
            submissionsForScoring,
            Math.max(0, item.points),
          ),
        submissionPenaltyPoints: calculateContestQuestionPenaltyPoints(
          item.question_id,
          item.submission_type,
          submissionsForScoring,
        ),
        submissionImages: submission?.images ?? [],
      }
    }),
  }

  return (
    <PageShell>
      <ContestRoom
        contest={initialContest}
        activeQuestionId={
          Array.isArray(query.problem) ? query.problem[0] ?? null : query.problem ?? null
        }
      />
    </PageShell>
  )
}
