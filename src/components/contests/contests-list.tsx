import { cookies } from "next/headers"
import Link from "next/link"
import { redirect } from "next/navigation"
import { PageShell, PageSection } from "@/components/layout/page-shell"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { ContestLogo } from "@/components/contests/contest-logo"
import EnrollButton from "@/components/contests/enroll-button"
import StarButton from "@/components/contests/star-button"
import { cn } from "@/lib/cn"
import { getAuthSession, withTimeout } from "@/lib/auth"
import { areContestResultsAvailable, getEffectiveContestStatus } from "@/lib/contests"
import { createClient } from "@/utils/supabase/server"

const DEFAULT_PAGE_SIZE = 25

type ContestRow = {
  id: string
  title: string
  description: string | null
  status: string
  level: string | null
  starts_at: string | null
  ends_at: string | null
  finalized_at: string | null
  created_at: string | null
}

type ContestsListProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
  levelOverride?: "JUNIOR" | "SENIOR" | "BOTH"
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

function formatDate(value: string | null) {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString("az-AZ", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function formatDuration(startsAt: string | null, endsAt: string | null) {
  if (!startsAt || !endsAt) return "—"
  const start = new Date(startsAt).getTime()
  const end = new Date(endsAt).getTime()
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return "—"
  const minutes = Math.round((end - start) / 60000)
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours ? `${hours}s${remainder ? ` ${remainder}d` : ""}` : `${remainder}d`
}

function levelLabel(level: string | null) {
  if (level === "JUNIOR") return "Junior"
  if (level === "SENIOR") return "Senior"
  if (level === "BOTH") return "Hər iki bölmə"
  return "—"
}

function getPageItems(currentPage: number, totalPages: number) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
  if (currentPage <= 4) return [1, 2, 3, 4, 5, "end", totalPages] as const
  if (currentPage >= totalPages - 3) {
    return [1, "start", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages] as const
  }
  return [1, "start", currentPage - 1, currentPage, currentPage + 1, "end", totalPages] as const
}

function buildUrl(
  resolved: Record<string, string | undefined>,
  overrides: Record<string, string | number | undefined>,
) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(resolved)) {
    if (value) params.set(key, value)
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === "" || value === "all") params.delete(key)
    else params.set(key, String(value))
  }
  return `/contests?${params.toString()}`
}

async function safeSupabaseCall<T>(promise: unknown): Promise<T | null> {
  try {
    return await withTimeout(promise as Promise<T>, 5_000)
  } catch {
    return null
  }
}

export async function ContestsList({ searchParams, levelOverride }: ContestsListProps) {
  const resolvedParams = await searchParams
  const resolved: Record<string, string | undefined> = {
    search: firstValue(resolvedParams.search) || undefined,
    type: firstValue(resolvedParams.type) || "all",
    participation: firstValue(resolvedParams.participation) || "all",
    level: levelOverride ?? (firstValue(resolvedParams.level) || "all"),
    starred: firstValue(resolvedParams.starred) === "true" ? "true" : undefined,
  }

  const search = resolved.search ?? ""
  const type = ["upcoming", "ongoing", "past"].includes(resolved.type ?? "") ? resolved.type! : "all"
  const participation = ["registered", "not-registered"].includes(resolved.participation ?? "")
    ? resolved.participation!
    : "all"
  const level = levelOverride ?? (["JUNIOR", "SENIOR", "BOTH"].includes(resolved.level ?? "") ? resolved.level! : "all")
  const starred = resolved.starred === "true"
  const upcomingPage = Math.max(1, Number.parseInt(firstValue(resolvedParams.upcomingPage), 10) || 1)
  const ongoingPage = Math.max(1, Number.parseInt(firstValue(resolvedParams.ongoingPage), 10) || 1)
  const finishedPage = Math.max(1, Number.parseInt(firstValue(resolvedParams.finishedPage ?? resolvedParams.page), 10) || 1)
  const pageSize = DEFAULT_PAGE_SIZE

  const supabase = createClient(await cookies())
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const userId = session?.user.role === "user" ? session.user.id : null

  let contestIdsForParticipation: string[] | null = null
  let contestIdsForStarred: string[] | null = null
  if (userId && (participation !== "all" || starred)) {
    const [attempts, favorites] = await Promise.all([
      participation !== "all"
        ? supabase.from("contest_attempts").select("contest_id").eq("user_id", userId)
        : Promise.resolve({ data: [] }),
      starred
        ? supabase.from("contest_favorites").select("contest_id").eq("user_id", userId)
        : Promise.resolve({ data: [] }),
    ])
    contestIdsForParticipation = ((attempts.data ?? []) as { contest_id: string }[]).map((row) => row.contest_id)
    contestIdsForStarred = ((favorites.data ?? []) as { contest_id: string }[]).map((row) => row.contest_id)
  }

  const now = new Date().toISOString()

  async function fetchSection(section: "upcoming" | "ongoing" | "finished", page: number) {
    let query = supabase
      .from("contests")
      .select(
        "id, title, description, status, level, starts_at, ends_at, finalized_at, created_at",
        { count: "exact" },
      )

    if (!isAdmin) query = query.in("status", ["PUBLISHED", "COMPLETED"])
    if (search) query = query.ilike("title", `%${search}%`)
    if (level === "JUNIOR" || level === "SENIOR") query = query.in("level", [level, "BOTH"])
    else if (level === "BOTH") query = query.eq("level", "BOTH")

    if (section === "upcoming") {
      query = query.gt("starts_at", now).neq("status", "COMPLETED")
    } else if (section === "ongoing") {
      query = query.lte("starts_at", now).neq("status", "COMPLETED").or(`ends_at.gt.${now},ends_at.is.null`)
    } else {
      query = query.lte("ends_at", now)
    }

    if (participation === "registered" && contestIdsForParticipation) {
      query = contestIdsForParticipation.length
        ? query.in("id", contestIdsForParticipation)
        : query.eq("id", "00000000-0000-0000-0000-000000000000")
    } else if (participation === "not-registered" && contestIdsForParticipation) {
      if (contestIdsForParticipation.length) query = query.not("id", "in", `(${contestIdsForParticipation.join(",")})`)
    }
    if (starred && contestIdsForStarred) {
      query = contestIdsForStarred.length
        ? query.in("id", contestIdsForStarred)
        : query.eq("id", "00000000-0000-0000-0000-000000000000")
    }

    const offset = (page - 1) * pageSize
    const result = await safeSupabaseCall<{ data: ContestRow[]; count: number; error: unknown }>(
      query
        .order("starts_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1),
    )
    if (result?.error) console.error(`Error loading ${section} contests:`, result.error)
    return {
      contests: result?.data ?? [],
      count: result?.count ?? 0,
    }
  }

  const [upcomingResult, ongoingResult, finishedResult] = await Promise.all([
    type === "past" ? Promise.resolve({ contests: [], count: 0 }) : fetchSection("upcoming", upcomingPage),
    type === "past" ? Promise.resolve({ contests: [], count: 0 }) : fetchSection("ongoing", ongoingPage),
    type === "upcoming" || type === "ongoing" ? Promise.resolve({ contests: [], count: 0 }) : fetchSection("finished", finishedPage),
  ])

  for (const [section, result, page] of [
    ["upcoming", upcomingResult, upcomingPage],
    ["ongoing", ongoingResult, ongoingPage],
    ["finished", finishedResult, finishedPage],
  ] as const) {
    const totalPages = Math.max(1, Math.ceil(result.count / pageSize))
    if (result.count > 0 && page > totalPages) {
      redirect(buildUrl(resolved, {
        [`${section}Page`]: totalPages,
      }))
    }
  }

  const contests = [
    ...upcomingResult.contests,
    ...ongoingResult.contests,
    ...finishedResult.contests,
  ]
  const contestIds = contests.map((contest) => contest.id)
  const [statsResult, attemptsResult, favoritesResult] = await Promise.all([
    contestIds.length
      ? safeSupabaseCall<{ data: { contest_id: string; question_count: number | string; participant_count: number | string }[] }>(
          supabase.rpc("get_contest_stats", { p_contest_ids: contestIds }),
        )
      : Promise.resolve({ data: [] }),
    userId && contestIds.length
      ? safeSupabaseCall<{ data: { contest_id: string }[] }>(
          supabase.from("contest_attempts").select("contest_id").eq("user_id", userId).in("contest_id", contestIds),
        )
      : Promise.resolve({ data: [] }),
    userId && contestIds.length
      ? safeSupabaseCall<{ data: { contest_id: string }[] }>(
          supabase.from("contest_favorites").select("contest_id").eq("user_id", userId).in("contest_id", contestIds),
        )
      : Promise.resolve({ data: [] }),
  ])

  const stats = new Map<string, { questions: number; participants: number }>()
  for (const row of statsResult?.data ?? []) {
    stats.set(row.contest_id, {
      questions: Number(row.question_count),
      participants: Number(row.participant_count),
    })
  }
  const enrolledIds = new Set((attemptsResult?.data ?? []).map((row) => row.contest_id))
  const favoriteIds = new Set((favoritesResult?.data ?? []).map((row) => row.contest_id))

  const listParams: Record<string, string | undefined> = {
    search: resolved.search,
    type: type !== "all" ? type : undefined,
    participation: participation !== "all" ? participation : undefined,
    level: level !== "all" ? level : undefined,
    starred: starred ? "true" : undefined,
  }

  const renderSection = (
    title: string,
    sectionType: "upcoming" | "ongoing" | "finished",
    sectionContests: ContestRow[],
    sectionCount: number,
    sectionPage: number,
  ) => {
    const pageKey = `${sectionType}Page`
    const totalPages = Math.max(1, Math.ceil(sectionCount / pageSize))
    return (
      <section className="mb-8 last:mb-0">
        <h2 className="mb-3 text-lg font-semibold tracking-tight">{title}</h2>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="table min-w-[860px]">
            <thead>
              <tr>
                <th className="w-[46%]">Kontest</th>
                <th className="w-32 text-center">Kateqoriya</th>
                <th className="w-40 text-center">Başlama</th>
                <th className="w-28 text-center">Müddət</th>
                <th className="w-28 text-center">Status</th>
                <th className="w-24 text-center">İştirakçı</th>
                <th className="w-28 text-center">Nəticə</th>
              </tr>
            </thead>
            <tbody>
              {sectionContests.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-muted-foreground">
                    Bu bölmədə uyğun kontest tapılmadı
                  </td>
                </tr>
              ) : sectionContests.map((contest) => {
                const effectiveStatus = getEffectiveContestStatus(contest.status, contest.starts_at, contest.ends_at)
                const statusLabel =
                  effectiveStatus === "UPCOMING" ? "Tezliklə"
                  : effectiveStatus === "RUNNING" ? "Açıqdır"
                  : effectiveStatus === "FINISHED" || effectiveStatus === "COMPLETED" ? "Başa çatıb"
                  : contest.status === "DRAFT" ? "Yayımlanmamış" : "Başa çatıb"
                const resultsAvailable =
                  (effectiveStatus === "FINISHED" || effectiveStatus === "COMPLETED") &&
                  (session?.user.role === "admin" ||
                    areContestResultsAvailable(
                      contest.ends_at,
                      contest.finalized_at,
                    ))
                const contestStats = stats.get(contest.id) ?? { questions: 0, participants: 0 }
                const returnTo = buildUrl(resolved, {
                  upcomingPage,
                  ongoingPage,
                  finishedPage,
                })
                const isUpcoming = effectiveStatus === "UPCOMING"
                return (
                  <tr key={contest.id}>
                    <td className="px-4 py-3">
                      {isUpcoming ? (
                        <span className="font-medium text-foreground">{contest.title}</span>
                      ) : (
                        <Link href={`/contests/${contest.id}?returnTo=${encodeURIComponent(returnTo)}`} className="font-medium text-foreground hover:text-accent">
                          {contest.title}
                        </Link>
                      )}
                      {contest.description && (
                        <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{contest.description}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-xs">{levelLabel(contest.level)}</td>
                    <td className="px-4 py-3 text-center text-xs">{formatDate(contest.starts_at)}</td>
                    <td className="px-4 py-3 text-center text-xs">{formatDuration(contest.starts_at, contest.ends_at)}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={resultsAvailable ? "secondary" : "outline"} className="text-xs">
                        {statusLabel}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center font-mono text-xs tabular-nums">{contestStats.participants}</td>
                    <td className="px-4 py-3 text-center">
                      {resultsAvailable ? (
                        <Link href={`/contests/${contest.id}/standings`} className="text-xs font-medium text-accent hover:underline">
                          Nəticələr
                        </Link>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                      {session?.user && (
                        <div className="mt-2 flex items-center justify-center gap-1">
                          {contest.status !== "DRAFT" && (
                            <EnrollButton contestId={contest.id} enrolled={enrolledIds.has(contest.id)} />
                          )}
                          <StarButton contestId={contest.id} isFavorited={favoriteIds.has(contest.id)} />
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {sectionContests.length > 0 && (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground">
              Səhifə {sectionPage} / {totalPages} · {sectionCount} kontest
            </div>
            {totalPages > 1 && (
              <nav aria-label={`${title} səhifələri`} className="flex flex-wrap items-center gap-1">
                <Link
                  href={buildUrl(listParams, { [pageKey]: Math.max(1, sectionPage - 1) })}
                  aria-disabled={sectionPage === 1}
                  className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", sectionPage === 1 ? "pointer-events-none border-input text-muted-foreground opacity-50" : "border-input text-muted-foreground hover:bg-accent")}
                >
                  ← Əvvəlki
                </Link>
                {getPageItems(sectionPage, totalPages).map((item) =>
                  typeof item === "number" ? (
                    <Link
                      key={item}
                      href={buildUrl(listParams, { [pageKey]: item })}
                      aria-current={item === sectionPage ? "page" : undefined}
                      className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", item === sectionPage ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-accent")}
                    >
                      {item}
                    </Link>
                  ) : (
                    <span key={item} className="px-1 text-muted-foreground" aria-hidden="true">…</span>
                  ),
                )}
                <Link
                  href={buildUrl(listParams, { [pageKey]: Math.min(totalPages, sectionPage + 1) })}
                  aria-disabled={sectionPage === totalPages}
                  className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", sectionPage === totalPages ? "pointer-events-none border-input text-muted-foreground opacity-50" : "border-input text-muted-foreground hover:bg-accent")}
                >
                  Növbəti →
                </Link>
              </nav>
            )}
          </div>
        )}
      </section>
    )
  }

  return (
    <PageShell>
      <PageSection size="xl" className="bg-surface-reading">
        <header className="mb-8 flex items-center gap-4 border-b border-border pb-6">
          <ContestLogo className="h-16 w-16 sm:h-20 sm:w-20" />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Kontestlər
          </h1>
        </header>

        <form method="get" className="mb-6 flex flex-wrap items-end gap-3 border-b border-border pb-4">
          <input type="hidden" name="page" value="1" />
          <div className="min-w-[220px] flex-1">
            <Input name="search" placeholder="Kontest axtarış" defaultValue={search} />
          </div>
          <select name="type" defaultValue={type} className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
            <option value="all">Bütün statuslar</option>
            <option value="upcoming">Tezliklə</option>
            <option value="ongoing">Açıq</option>
            <option value="past">Başa çatıb</option>
          </select>
          <select name="level" defaultValue={level} className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" disabled={Boolean(levelOverride)}>
            <option value="all">Hamısı kateqoriya</option>
            <option value="JUNIOR">Junior</option>
            <option value="SENIOR">Senior</option>
            <option value="BOTH">Hər iki bölmə</option>
          </select>
          {Boolean(session?.user) && (
            <>
              <select name="participation" defaultValue={participation} className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
                <option value="all">İştirak: Hamısı</option>
                <option value="registered">Qeydiyyatdan keçib</option>
                <option value="not-registered">Keçməyib</option>
              </select>
              <select name="starred" defaultValue={starred ? "true" : "false"} className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground">
                <option value="false">Təyinlər: Hamısı</option>
                <option value="true">Yalnız təyin edilmişlər</option>
              </select>
            </>
          )}
          <button type="submit" className="rounded-md border border-input px-3 py-2 text-sm hover:bg-accent">Filtrlə</button>
        </form>

        {(type === "all" || type === "upcoming") &&
          renderSection("Tezliklə açılacaq kontestlər", "upcoming", upcomingResult.contests, upcomingResult.count, upcomingPage)}
        {(type === "all" || type === "ongoing") &&
          renderSection("Açıq kontestlər", "ongoing", ongoingResult.contests, ongoingResult.count, ongoingPage)}
        {(type === "all" || type === "past") &&
          renderSection("Başa çatmış kontestlər", "finished", finishedResult.contests, finishedResult.count, finishedPage)}
      </PageSection>
    </PageShell>
  )
}
