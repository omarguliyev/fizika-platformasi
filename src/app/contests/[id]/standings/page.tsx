import { cookies } from "next/headers"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getAuthSession } from "@/lib/auth"
import { PageShell } from "@/components/layout/page-shell"
import { ContestLogo } from "@/components/contests/contest-logo"
import { areContestResultsAvailable } from "@/lib/contests"
import {
  calculateContestQuestionAwardedPointsForUser,
  calculateContestQuestionPenaltyPoints,
} from "@/lib/contest-scoring"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

const PAGE_SIZE = 500

type Attempt = {
  id: string
  user_id: string
  rating_division: string | null
}

type Submission = {
  id: string
  attempt_id: string
  question_id: string
  status: string
  is_correct: boolean
  points: number
  wrong_attempts?: number
  is_practice: boolean
  submitted_at: string
  request_id?: string | null
}

type SubmissionHistory = {
  id: string
  attempt_id: string
  question_id: string
  status: string
  is_correct: boolean
  points: number
  is_practice: boolean
  submitted_at: string
  request_id?: string | null
}

type Standing = {
  attemptId: string
  userId: string
  name: string
  division: string
  points: number
  penaltyPoints: number
  rank: number
  ratingChange: number | null
  problemPoints: Map<string, number>
}

async function loadPages<T>(
  loadPage: (offset: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  label: string,
): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await loadPage(offset)
    if (error) {
      console.error(`Could not load contest ${label}:`, error)
      throw new Error(`Kontest ${label} məlumatlarını yükləmək olmadı.`)
    }
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

export default async function ContestStandingsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const supabase = createClient(await cookies())
  let contestQuery = supabase
    .from("contests")
    .select("id, title, status, level, ends_at, finalized_at")
    .eq("id", id)
  if (!isAdmin) contestQuery = contestQuery.in("status", ["PUBLISHED", "COMPLETED"])

  const { data: contest, error: contestError } = await contestQuery.maybeSingle()
  if (contestError) {
    console.error("Could not load contest for standings:", contestError)
    throw new Error("Kontesti yükləmək olmadı.")
  }
  if (!contest) notFound()
  if (
    !isAdmin &&
    !areContestResultsAvailable(contest.ends_at, contest.finalized_at)
  ) {
    notFound()
  }

  const service = createServiceClient()
  const attempts = await loadPages<Attempt>(
    (offset) =>
      service
        .from("contest_attempts")
        .select("id, user_id, rating_division")
        .eq("contest_id", id)
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1),
    "iştirakçı",
  )

  const questionRowsResult = await service
    .from("contest_questions")
    .select("question_id, points, submission_type, order")
    .eq("contest_id", id)
    .order("order", { ascending: true })
  if (questionRowsResult.error) {
    console.error("Could not load contest questions for standings:", questionRowsResult.error)
    throw new Error("Kontest məsələlərini yükləmək olmadı.")
  }
  const questions = questionRowsResult.data ?? []

  const attemptIds = attempts.map((attempt) => attempt.id)
  const submissions: Submission[] = []
  const submissionHistory: SubmissionHistory[] = []
  for (let index = 0; index < attemptIds.length; index += 100) {
    const attemptChunk = attemptIds.slice(index, index + 100)
    const chunk = await loadPages<Submission>(
      (offset) =>
        service
          .from("contest_submissions")
          .select("id, attempt_id, question_id, status, is_correct, points, wrong_attempts, is_practice, submitted_at, request_id")
          .in("attempt_id", attemptChunk)
          .order("submitted_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1),
      "göndəriş",
    )
    submissions.push(...chunk)
    const historyChunk = await loadPages<SubmissionHistory>(
      (offset) =>
        service
          .from("contest_submission_history")
          .select("id, attempt_id, question_id, status, is_correct, points, is_practice, submitted_at, request_id")
          .in("attempt_id", attemptChunk)
          .order("submitted_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1),
      "göndəriş tarixçəsi",
    )
    submissionHistory.push(...historyChunk)
  }

  const userIds = [...new Set(attempts.map((attempt) => attempt.user_id))]
  const profiles: { id: string; username: string | null; display_name: string | null; level: string | null }[] = []
  for (let index = 0; index < userIds.length; index += 100) {
    const { data, error } = await service
      .from("profiles")
      .select("id, username, display_name, level")
      .in("id", userIds.slice(index, index + 100))
    if (error) {
      console.error("Could not load contest participant names:", error)
      throw new Error("İştirakçı məlumatlarını yükləmək olmadı.")
    }
    profiles.push(...(data ?? []))
  }

  const rewards = contest.finalized_at
    ? await loadPages<{
        user_id: string
        final_rank: number
        rating_change: number | null
      }>(
        (offset) =>
          service
            .from("contest_rewards")
            .select("user_id, final_rank, rating_change")
            .eq("contest_id", id)
            .order("final_rank", { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1),
        "yekun nəticə",
      )
    : []

  const profileById = new Map(profiles.map((profile) => [profile.id, profile]))
  const rewardByUser = new Map(rewards.map((reward) => [reward.user_id, reward]))
  const submissionsByAttempt = new Map<string, Submission[]>()
  for (const submission of submissions) {
    const items = submissionsByAttempt.get(submission.attempt_id) ?? []
    items.push(submission)
    submissionsByAttempt.set(submission.attempt_id, items)
  }
  const attemptUserById = new Map(attempts.map((attempt) => [attempt.id, attempt.user_id]))
  const submissionsWithUser = [...submissions, ...submissionHistory].map((submission) => {
    const userId = attemptUserById.get(submission.attempt_id)
    if (!userId) {
      console.error("Contest submission has no matching participant attempt:", submission.id)
      throw new Error("Kontest göndərişinin iştirakçısını tapmaq olmadı.")
    }
    return { ...submission, user_id: userId }
  })
  const participantCount = new Set(attempts.map((attempt) => attempt.user_id)).size

  const pendingEvaluationCount = submissions.filter(
    (submission) =>
      !submission.is_practice &&
      (submission.status === "submitted" || submission.status === "under_review"),
  ).length
  const standings: Standing[] = attempts.map((attempt) => {
    const profile = profileById.get(attempt.user_id)
    const division =
      attempt.rating_division ??
      (contest.level === "JUNIOR" || contest.level === "SENIOR"
        ? contest.level
        : contest.level === "BOTH" &&
            (profile?.level === "JUNIOR" || profile?.level === "SENIOR")
          ? profile.level
          : "—")
    const participantSubmissions = submissionsByAttempt.get(attempt.id) ?? []
    const problemPoints = new Map<string, number>()
    let questionPoints = 0
    let penaltyPoints = 0
    for (const question of questions) {
      const awarded = calculateContestQuestionAwardedPointsForUser(
        attempt.user_id,
        question.question_id,
        question.submission_type,
        submissionsWithUser,
        participantCount,
        Math.max(0, question.points),
      )
      problemPoints.set(question.question_id, awarded)
      questionPoints += awarded
      penaltyPoints += calculateContestQuestionPenaltyPoints(
        question.question_id,
        question.submission_type,
        participantSubmissions,
      )
    }

    const reward = rewardByUser.get(attempt.user_id)
    return {
      attemptId: attempt.id,
      userId: attempt.user_id,
      name: profile?.display_name || profile?.username || "İştirakçı",
      division,
      points: Math.max(0, questionPoints + penaltyPoints),
      penaltyPoints,
      rank: reward?.final_rank ?? 0,
      ratingChange: reward?.rating_change ?? null,
      problemPoints,
    }
  })

  if (!contest.finalized_at) {
    standings.sort(
      (left, right) =>
        left.division.localeCompare(right.division) ||
        right.points - left.points ||
        left.name.localeCompare(right.name),
    )
    let currentDivision = ""
    let previousPoints: number | null = null
    let currentRank = 0
    standings.forEach((standing, index) => {
      if (standing.division !== currentDivision) {
        currentDivision = standing.division
        previousPoints = null
        currentRank = 0
      }
      if (standing.points !== previousPoints) currentRank = index + 1
      standing.rank = currentRank
      previousPoints = standing.points
    })
  }

  return (
    <PageShell>
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <Link
          href={`/contests/${encodeURIComponent(id)}`}
          className="text-sm font-medium text-accent hover:underline"
        >
          ← {contest.title}
        </Link>
        <header className="border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <ContestLogo className="h-12 w-12" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">Nəticələr</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {contest.finalized_at ? "Yekun nəticələr" : "İlkin nəticələr"} · {standings.length} iştirakçı
              </p>
            </div>
          </div>
        </header>
        {!contest.finalized_at && pendingEvaluationCount > 0 && (
          <p className="border border-warning/30 bg-warning/5 px-3 py-2 text-sm text-warning">
            {pendingEvaluationCount} əl ilə qiymətləndirmə gözləyir. Nəticələr yekun deyil.
          </p>
        )}
        {standings.length ? (
          <div className="overflow-x-auto border-y border-border">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead className="bg-surface-muted text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-3 font-medium">Yer</th>
                  <th scope="col" className="px-3 py-3 font-medium">İştirakçı</th>
                  <th scope="col" className="px-3 py-3 font-medium">Bölmə</th>
                  {questions.map((question, index) => (
                    <th key={question.question_id} scope="col" className="px-3 py-3 text-right font-medium">
                      {String.fromCharCode(65 + index)}
                    </th>
                  ))}
                  <th
                    scope="col"
                    title="Hər səhv avtomatik cavab üçün 100 CP çıxılır"
                    className="px-3 py-3 text-right font-medium"
                  >
                    Çıxılan CP
                  </th>
                  <th
                    scope="col"
                    title="Cərimələr çıxıldıqdan sonra ümumi xal; minimum 0 CP"
                    className="px-3 py-3 text-right font-semibold text-foreground"
                  >
                    Cəmi CP
                  </th>
                  {contest.finalized_at && (
                    <th
                      scope="col"
                      title="Bu kontestdə reytinqinizə edilən dəyişiklikdir; 0 reytinqiniz dəyişmədiyini bildirir."
                      className="px-3 py-3 text-right font-medium"
                    >
                      Reytinq dəyişikliyi
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {standings.map((standing) => (
                  <tr key={standing.attemptId} className="border-t border-border">
                    <td className="px-3 py-3 font-semibold tabular-nums text-foreground">
                      {standing.rank ? `#${standing.rank}` : "—"}
                    </td>
                    <td className="px-3 py-3 text-foreground">{standing.name}</td>
                    <td className="px-3 py-3 text-muted-foreground">{standing.division}</td>
                    {questions.map((question) => (
                      <td key={question.question_id} className="px-3 py-3 text-right tabular-nums text-foreground">
                        {standing.problemPoints.get(question.question_id) ?? 0}
                      </td>
                    ))}
                    <td
                      className={`px-3 py-3 text-right font-medium tabular-nums ${
                        standing.penaltyPoints < 0 ? "text-warning" : "text-muted-foreground"
                      }`}
                    >
                      {standing.penaltyPoints}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums text-foreground">
                      {standing.points}
                    </td>
                    {contest.finalized_at && (
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                        {standing.ratingChange === null
                          ? "—"
                          : `${standing.ratingChange > 0 ? "+" : ""}${standing.ratingChange}`}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">
            Hələ iştirakçı yoxdur.
          </p>
        )}
      </main>
    </PageShell>
  )
}
