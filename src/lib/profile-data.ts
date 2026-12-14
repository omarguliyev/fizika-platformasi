import prisma from "@/lib/prisma"
import type { SupabaseClient } from "@supabase/supabase-js"
import { createServiceClient } from "@/utils/supabase/service"

export type ProfileTab =
  | "profile"
  | "settings"
  | "contests"
  | "submissions"
  | "problemset"
  | "achievements"

export type PublicProfile = {
  id: string
  username: string | null
  display_name: string | null
  avatar_url: string | null
  xp: number
  level: string | null
  created_at: string
}

export type ContestHistoryRow = {
  id: string
  title: string
  date: string | null
  points: number | null
  result: string
  division: string | null
  rank: number | null
  ratingChange: number | null
}

export type ProfileSubmissionRow = {
  id: string
  problem: string
  source: string
  submittedAt: string
  verdict: string
  points: number | null
}

export type ProblemsetRow = {
  id: string
  problem: string
  status: string
  updatedAt: string | null
  points: number | null
}

export type ProfileStatistics = {
  rank: number | null
  contestCount: number
  solvedCount: number | null
  problemsetSolvedCount: number | null
  submissionCount: number
  warning: string | null
}

export type XpTransactionType =
  | "contest_reward"
  | "first_contest_reward"
  | "problemset_reward"
  | "admin_adjustment"
  | "bonus"
  | "legacy_adjustment"

export type XpHistoryPoint = {
  id: string
  transactionType: XpTransactionType
  description: string
  date: string
  amount: number
  previousBalance: number
  balance: number
  contestId: string | null
  contestTitle: string | null
  sequenceNumber: number
  source: string
  sourceKey: string
  chartPointId: string
}

export type XpChartPoint = XpHistoryPoint & {
  rank: number | null
  points: number | null
  maxPoints: number | null
  ratingChange: number | null
  ratingAfter: number | null
}

export type XpHistory = {
  points: XpHistoryPoint[]
  chartPoints: XpChartPoint[]
  currentXp: number
  warning: string | null
}

export type ProfileSidebarData = {
  upcomingContest: { id: string; title: string; startsAt: string } | null
  upcomingContestUnavailable: boolean
  topUsers: { id: string; username: string | null; xp: number }[]
  rankingsUnavailable: boolean
}

export function parseProfileTab(value: string | string[] | undefined): ProfileTab {
  const tab = Array.isArray(value) ? value[0] : value
  switch (tab) {
    case "settings":
    case "contests":
    case "submissions":
    case "problemset":
    case "achievements":
      return tab
    default:
      return "profile"
  }
}

function firstRelated<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null
}

function throwOnSupabaseError(error: unknown, message: string): void {
  if (error) {
    throw new Error(message, { cause: error })
  }
}

function logSupabaseFailure(
  context: string,
  error: { code?: string; message: string },
): void {
  const message = error.message.trim()
  console.warn(context, {
    ...(error.code ? { code: error.code } : {}),
    message: message.startsWith("<")
      ? "Supabase returned an HTML error response."
      : message.slice(0, 300),
  })
}

async function loadAllPages<T>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const pageSize = 1000
  const rows: T[] = []

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error) {
      throw new Error(error.message)
    }
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) return rows
  }
}

async function loadProblemsetSolvedCount(
  profileId: string,
): Promise<number | null> {
  try {
    const { count, error } = await createServiceClient()
      .from("user_progress")
      .select("id, question:questions!inner(id)", { count: "exact", head: true })
      .eq("user_id", profileId)
      .eq("status", "completed")
      .eq("question.is_published", true)
    if (error) {
      logSupabaseFailure("Could not load problemset solved count:", error)
      return null
    }
    return count ?? 0
  } catch (error) {
    logSupabaseFailure(
      "Could not load problemset solved count:",
      error instanceof Error ? error : { message: String(error) },
    )
    return null
  }
}

export async function loadXpTransactionHistory(
  profileId: string,
  currentXp: number,
): Promise<XpHistory> {
  try {
    const service = createServiceClient()
    const transactions = await loadAllPages((from, to) =>
      service
        .from("xp_transactions")
        .select(
          "id, sequence_number, transaction_type, amount, previous_balance, new_balance, contest_id, contest_title, description, source, source_key, created_at",
        )
        .eq("user_id", profileId)
        .order("sequence_number", { ascending: true })
        .range(from, to),
    )
    let rewardQueryFailed = false
    const rewards = await loadAllPages((from, to) =>
      service
        .from("contest_rewards")
        .select(
          "contest_id, final_rank, final_points, max_points, rating_change, rating_after, finalized_at, contest:contests(title)",
        )
        .eq("user_id", profileId)
        .order("finalized_at", { ascending: true })
        .range(from, to),
    ).catch((error: unknown) => {
      rewardQueryFailed = true
      logSupabaseFailure(
        "Could not load contest placements for XP history:",
        error instanceof Error ? error : { message: String(error) },
      )
      return []
    })
    const points: XpHistoryPoint[] = transactions.map((transaction) => {
      if (!isXpTransactionType(transaction.transaction_type)) {
        throw new Error("XP transaction has an unknown transaction type")
      }
      return {
        id: transaction.id,
        sequenceNumber: transaction.sequence_number,
        transactionType: transaction.transaction_type,
        description: transaction.description,
        date: transaction.created_at,
        amount: transaction.amount,
        previousBalance: transaction.previous_balance,
        balance: transaction.new_balance,
        contestId: transaction.contest_id,
        contestTitle: transaction.contest_title,
        source: transaction.source,
        sourceKey: transaction.source_key,
        chartPointId: transaction.id,
      }
    })
    let balance = 0
    let hasGap = false
    for (const point of points) {
      if (
        point.previousBalance !== balance ||
        point.balance !== point.previousBalance + point.amount
      ) {
        hasGap = true
      }
      balance = point.balance
    }
    const ledgerWarning = hasGap
      ? "XP tranzaksiya zəncirində uyğunsuzluq aşkarlandı. Balans qeydləri avtomatik dəyişdirilməyib."
      : points.length === 0 && currentXp !== 0
        ? "Cari XP balansı var, lakin XP tranzaksiya qeydləri tapılmadı. Balans tarixçəsi migration-ını tətbiq edin."
        : balance !== currentXp
          ? `Tarixçənin son balansı ${balance.toLocaleString("az-AZ")} XP, cari profil balansı isə ${currentXp.toLocaleString("az-AZ")} XP-dir.`
          : null
    const warning =
      ledgerWarning ??
      (rewardQueryFailed
        ? "Kontest yerlərini yükləmək olmadı; XP nöqtələri mövcud tranzaksiyalardan göstərilir."
        : null)
    const rewardsByContest = new Map(
      rewards.map((reward) => [reward.contest_id, reward]),
    )
    const chartPoints: XpChartPoint[] = points.map((point) => {
      const reward = point.contestId
        ? rewardsByContest.get(point.contestId)
        : undefined
      return {
        ...point,
        contestTitle:
          point.contestTitle ??
          (reward ? firstRelated(reward.contest)?.title ?? null : null),
        rank: reward?.final_rank ?? null,
        points: reward?.final_points ?? null,
        maxPoints: reward?.max_points ?? null,
        ratingChange: reward?.rating_change ?? null,
        ratingAfter: reward?.rating_after ?? null,
      }
    })
    return { points, chartPoints, currentXp, warning }
  } catch (error) {
    logSupabaseFailure(
      "Could not load XP transaction history from Supabase:",
      error instanceof Error ? error : { message: String(error) },
    )
    return {
      points: [],
      chartPoints: [],
      currentXp,
      warning: "XP tarixçəsini yükləmək olmadı. Bir az sonra yenidən cəhd edin.",
    }
  }

  function isXpTransactionType(value: string): value is XpTransactionType {
    return [
      "contest_reward",
      "first_contest_reward",
      "problemset_reward",
      "admin_adjustment",
      "bonus",
      "legacy_adjustment",
    ].includes(value)
  }
}

export async function loadProfileStatistics(
  profile: PublicProfile,
  supabase: SupabaseClient,
  isOwner: boolean,
): Promise<ProfileStatistics> {
  const [
    higherXpResult,
    contestSolves,
    legacyContestCount,
    legacyContestSubmissions,
    problemsetSolvedCount,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .gt("xp", profile.xp),
    prisma.contestQuestionSolve.count({ where: { userId: profile.id } }),
    prisma.contestEnrollment.count({ where: { userId: profile.id } }),
    prisma.contestSubmission.count({ where: { userId: profile.id } }),
    loadProblemsetSolvedCount(profile.id),
  ])
  let contestCount = legacyContestCount
  let contestSolvedCount = contestSolves
  let submissionCount = legacyContestSubmissions
  const warnings: string[] = []

  if (higherXpResult.error) {
    logSupabaseFailure(
      "Could not load profile XP rank:",
      higherXpResult.error,
    )
    warnings.push("XP reytinq yerini hazırda hesablamaq olmadı.")
  }
  if (problemsetSolvedCount === null) {
    warnings.push("Məsələ toplusu həll sayı hazırda əlçatan deyil.")
  }

  if (isOwner) {
    const [
      attemptsResult,
      contestSubmissionsResult,
      correctContestResult,
    ] = await Promise.all([
      supabase
        .from("contest_attempts")
        .select("id", { count: "exact", head: true })
        .eq("user_id", profile.id),
      supabase
        .from("contest_submissions")
        .select("id, attempt:contest_attempts!inner(user_id)", {
          count: "exact",
          head: true,
        })
        .eq("attempt.user_id", profile.id),
      supabase
        .from("contest_submissions")
        .select("id, attempt:contest_attempts!inner(user_id)", {
          count: "exact",
          head: true,
        })
        .eq("is_correct", true)
        .eq("attempt.user_id", profile.id),
    ])
    const error =
      attemptsResult.error ??
      contestSubmissionsResult.error ??
      correctContestResult.error

    if (error) {
      logSupabaseFailure("Could not load current profile statistics:", error)
      warnings.push(
        "Cari kontest və problem statistikalarını tam yükləmək olmadı.",
      )
    } else {
      contestCount += attemptsResult.count ?? 0
      contestSolvedCount += correctContestResult.count ?? 0
      submissionCount += contestSubmissionsResult.count ?? 0
    }
  }

  return {
    rank: higherXpResult.error ? null : (higherXpResult.count ?? 0) + 1,
    contestCount,
    solvedCount:
      problemsetSolvedCount === null
        ? null
        : contestSolvedCount + problemsetSolvedCount,
    problemsetSolvedCount,
    submissionCount,
    warning: warnings.length > 0 ? `${warnings.join(" ")} Əsas profil göstərilir.` : null,
  }
}

export async function loadProfileSidebar(
  supabase: SupabaseClient,
): Promise<ProfileSidebarData> {
  const now = new Date().toISOString()
  const [contestResult, usersResult] = await Promise.all([
    supabase
      .from("contests")
      .select("id, title, starts_at")
      .eq("status", "PUBLISHED")
      .gt("starts_at", now)
      .order("starts_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("id, username, xp")
      .order("xp", { ascending: false })
      .order("created_at", { ascending: true })
      .limit(5),
  ])
  if (contestResult.error) {
    logSupabaseFailure(
      "Could not load upcoming contest profile sidebar:",
      contestResult.error,
    )
  }
  if (usersResult.error) {
    logSupabaseFailure(
      "Could not load XP ranking profile sidebar:",
      usersResult.error,
    )
  }

  return {
    upcomingContest: !contestResult.error && contestResult.data
      ? {
          id: contestResult.data.id,
          title: contestResult.data.title,
          startsAt: contestResult.data.starts_at,
        }
      : null,
    upcomingContestUnavailable: Boolean(contestResult.error),
    topUsers: usersResult.error ? [] : usersResult.data ?? [],
    rankingsUnavailable: Boolean(usersResult.error),
  }
}

export async function loadContestHistory(
  profileId: string,
  supabase: SupabaseClient,
  isOwner: boolean,
): Promise<ContestHistoryRow[]> {
  const [enrollments, legacyRows, ownAttemptsResult] = await Promise.all([
    prisma.contestEnrollment.findMany({
      where: { userId: profileId },
      orderBy: { enrolledAt: "desc" },
      take: 100,
      select: {
        enrolledAt: true,
        contest: { select: { id: true, title: true, startsAt: true } },
      },
    }),
    prisma.contestSubmission.findMany({
      where: { userId: profileId },
      orderBy: { submittedAt: "desc" },
      take: 200,
      select: {
        id: true,
        xpAwarded: true,
        isCorrect: true,
        submittedAt: true,
        question: {
          select: {
            contest: { select: { id: true, title: true, startsAt: true } },
          },
        },
      },
    }),
    isOwner
      ? supabase
          .from("contest_attempts")
          .select(
            "id, score, status, started_at, completed_at, contest:contests(id, title, starts_at)",
          )
          .eq("user_id", profileId)
          .order("started_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
  ])
  throwOnSupabaseError(ownAttemptsResult.error, "Kontest tarixçəsini yükləmək olmadı.")

  const legacyByContest = new Map<string, ContestHistoryRow>()
  for (const enrollment of enrollments) {
    legacyByContest.set(enrollment.contest.id, {
      id: enrollment.contest.id,
      title: enrollment.contest.title,
      date: (enrollment.contest.startsAt ?? enrollment.enrolledAt).toISOString(),
      points: null,
      result: "İştirak edib",
      division: null,
      rank: null,
      ratingChange: null,
    })
  }
  for (const row of legacyRows) {
    const contest = row.question.contest
    if (!contest) continue
    const existing = legacyByContest.get(contest.id)
    if (existing) {
      existing.points = (existing.points ?? 0) + row.xpAwarded
      if (row.isCorrect) existing.result = "Həll var"
    } else {
      legacyByContest.set(contest.id, {
        id: contest.id,
        title: contest.title,
        date: (contest.startsAt ?? row.submittedAt).toISOString(),
        points: row.xpAwarded,
        result: row.isCorrect ? "Həll var" : "İştirak edib",
        division: null,
        rank: null,
        ratingChange: null,
      })
    }
  }

  const attempts = (ownAttemptsResult.data ?? []).flatMap((attempt) => {
    const contest = firstRelated(attempt.contest)
    if (!contest) return []
    return [{
      id: attempt.id,
      title: contest.title,
      date: attempt.completed_at ?? attempt.started_at ?? contest.starts_at,
      points: attempt.score,
      result: attempt.status === "completed" ? "Tamamlanıb" : "Davam edir",
      division: null,
      rank: null,
      ratingChange: null,
    }]
  })

  const byId = new Map(
    [...legacyByContest.values(), ...attempts].map((row) => [row.id, row]),
  )
  return [...byId.values()].sort((left, right) =>
    (right.date ?? "").localeCompare(left.date ?? ""),
  )
}

export async function loadProfileSubmissions(
  profileId: string,
  supabase: SupabaseClient,
  isOwner: boolean,
): Promise<ProfileSubmissionRow[]> {
  const [legacyContestRows, contestResult] = await Promise.all([
      prisma.contestSubmission.findMany({
        where: { userId: profileId },
        orderBy: { submittedAt: "desc" },
        take: 100,
        select: {
          id: true,
          isCorrect: true,
          xpAwarded: true,
          submittedAt: true,
          question: {
            select: {
              title: true,
              contest: { select: { title: true } },
            },
          },
        },
      }),
      isOwner
        ? supabase
            .from("contest_submissions")
            .select("id, points, xp_awarded, status, is_correct, submitted_at, question:questions(title), attempt:contest_attempts!inner(user_id, contest:contests(title))")
            .eq("attempt.user_id", profileId)
            .order("submitted_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [], error: null }),
    ])
  throwOnSupabaseError(contestResult.error, "Göndəriş tarixçəsini yükləmək olmadı.")

  const legacy: ProfileSubmissionRow[] = [
    ...legacyContestRows.map((row) => ({
      id: `legacy-contest-${row.id}`,
      problem: row.question.title,
      source: row.question.contest?.title ?? "Kontest",
      submittedAt: row.submittedAt.toISOString(),
      verdict: row.isCorrect ? "Düzgün" : "Yanlış",
      points: row.xpAwarded,
    })),
  ]

  const currentContest: ProfileSubmissionRow[] = (contestResult.data ?? []).map(
    (row) => {
      const question = firstRelated(row.question)
      const attempt = firstRelated(row.attempt)
      const contest = firstRelated(attempt?.contest)
      return {
        id: `supabase-contest-${row.id}`,
        problem: question?.title ?? "Sual",
        source: contest?.title ?? "Kontest",
        submittedAt: row.submitted_at,
        verdict: row.status === "accepted" || row.is_correct ? "Düzgün" : row.status,
        points: row.points ?? row.xp_awarded,
      }
    },
  )
  return [...legacy, ...currentContest]
    .sort((left, right) => right.submittedAt.localeCompare(left.submittedAt))
    .slice(0, 100)
}

export async function loadProblemsetHistory(
  profileId: string,
  supabase: SupabaseClient,
  isOwner: boolean,
): Promise<ProblemsetRow[]> {
  const progressResult = isOwner
    ? await supabase
        .from("user_progress")
        .select("id, status, updated_at, question:questions(title)")
        .eq("user_id", profileId)
        .order("updated_at", { ascending: false })
        .limit(100)
    : { data: [], error: null }
  throwOnSupabaseError(progressResult.error, "Məsələ toplusu tarixçəsini yükləmək olmadı.")

  const progress: ProblemsetRow[] = (progressResult.data ?? []).map((row) => ({
    id: `progress-${row.id}`,
    problem: firstRelated(row.question)?.title ?? "Sual",
    status: row.status,
    updatedAt: row.updated_at,
    points: null,
  }))
  const rows = new Map<string, ProblemsetRow>()
  for (const row of progress) {
    const existing = rows.get(row.problem)
    const time = row.updatedAt ?? ""
    if (!existing || time > (existing.updatedAt ?? "")) rows.set(row.problem, row)
  }
  return [...rows.values()].sort((left, right) =>
    (right.updatedAt ?? "").localeCompare(left.updatedAt ?? ""),
  )
}
