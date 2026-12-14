import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { ProblemsetLogo } from "@/components/problems/problemset-logo"
import { Badge } from "@/components/ui/badge"
import { FavoriteStarButton } from "@/components/ui/favorite-star-button"
import Link from "next/link"
import { withTimeout } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { cn } from "@/lib/cn"

const PAGE_SIZE = 25

type Level = "all" | "JUNIOR" | "SENIOR" | "BOTH"
type Difficulty = "all" | "easy" | "medium" | "hard"
type SourceType = "all" | "original" | "contest" | "past_paper"
type Status = "all" | "solved" | "attempted" | "unsolved"
type Sort = "newest" | "oldest" | "xp-desc" | "xp-asc"

type QuestionRow = {
  id: string
  title: string
  statement: string
  topic: string | null
  subtopic: string | null
  difficulty: string | null
  question_type: string | null
  image_url: string | null
  source: string | null
  level: string | null
  source_type: string | null
  source_year: number | null
  source_problem_number: number | null
  source_contest_id: string | null
  is_published: boolean
  created_at: string | null
}

type UserProgressRow = {
  question_id: string
  status: string
}

async function safeSupabaseCall<T>(promise: unknown, label = "supabase"): Promise<T | null> {
  try {
    return await withTimeout(promise as Promise<T>, 5_000)
  } catch (err) {
    console.error(`Problemset query failed [${label}]:`, err)
    return null
  }
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

function difficultyLabel(d: string | null | undefined) {
  switch (d) {
    case "easy": return "Asan"
    case "medium": return "Orta"
    case "hard": return "Çətin"
    default: return "Göstərilməyib"
  }
}

function difficultyVariant(d: string | null | undefined) {
  switch (d) {
    case "easy": return "success"
    case "medium": return "warning"
    case "hard": return "destructive"
    default: return "outline"
  }
}

function sourceLabel(st: string | null | undefined) {
  switch (st) {
    case "contest": return "Kontestdən"
    case "past_paper": return "Keçmiş imtahan"
    case "original": return "Orijinal"
    default: return "—"
  }
}

function statusLabel(s: "solved" | "attempted" | "unsolved") {
  switch (s) {
    case "solved": return "Həll edilib"
    case "attempted": return "Cəhd edilib"
    case "unsolved": return "Həll edilməyib"
  }
}

function statusVariant(s: "solved" | "attempted" | "unsolved") {
  switch (s) {
    case "solved": return "success"
    case "attempted": return "warning"
    case "unsolved": return "outline"
  }
}

function difficultyXp(difficulty: string | null | undefined): number {
  switch (difficulty) {
    case "easy": return 10
    case "medium": return 25
    case "hard": return 50
    default: return 0
  }
}

export default async function ProblemsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const supabase = createClient(await cookies())
  const session = await getAuthSession()
  const userId = session?.user.role === "user" ? session.user.id : null
  const starred = Boolean(userId && firstValue(params.starred) === "true")
  let favoriteIds = new Set<string>()
  let favoriteLoadError = false

  if (starred && userId) {
    const favoritesResult = await safeSupabaseCall<{
      data: { question_id: string }[] | null
      error: unknown
    }>(
      supabase
        .from("question_favorites")
        .select("question_id")
        .eq("user_id", userId),
      "problem favorites",
    )
    if (!favoritesResult || favoritesResult.error) {
      if (favoritesResult?.error) {
        console.error("Error fetching problem favorites:", favoritesResult.error)
      }
      throw new Error("Təyin edilmiş məsələləri yükləmək olmadı.")
    }
    favoriteIds = new Set((favoritesResult.data ?? []).map((favorite) => favorite.question_id))
  }

  const search = firstValue(params.search).slice(0, 100)
  const rawDifficulty = firstValue(params.difficulty)
  const difficulty: Difficulty = ["easy", "medium", "hard"].includes(rawDifficulty)
    ? rawDifficulty as Difficulty
    : "all"
  const rawDivision = firstValue(params.division)
  const divisionLevel =
    rawDivision === "junior" ? "JUNIOR" : rawDivision === "senior" ? "SENIOR" : null
  const rawLevel = firstValue(params.level)
  const level: Level = divisionLevel
    ? (divisionLevel as Level)
    : ["JUNIOR", "SENIOR", "BOTH"].includes(rawLevel)
      ? rawLevel as Level
      : "all"
  const rawSourceType = firstValue(params.source_type)
  const sourceType: SourceType = ["original", "contest", "past_paper"].includes(rawSourceType)
    ? rawSourceType as SourceType
    : "all"
  const rawTopic = firstValue(params.topic).slice(0, 100)
  const rawStatus = firstValue(params.status)
  const status: Status = ["solved", "attempted", "unsolved"].includes(rawStatus)
    ? rawStatus as Status
    : "all"
  const rawSort = firstValue(params.sort)
  const sort: Sort = ["newest", "oldest", "xp-desc", "xp-asc"].includes(rawSort)
    ? rawSort as Sort
    : "newest"
  const page = Math.max(1, Number.parseInt(firstValue(params.page), 10) || 1)

  const levelLabels: Record<Level, string> = {
    all: "Hər iki kateqoriya",
    JUNIOR: "Junior",
    SENIOR: "Senior",
    BOTH: "Hər iki bölmə",
  }

  const sourceLabels: Record<SourceType, string> = {
    all: "Bütün mənbələr",
    original: "Orijinal",
    contest: "Kontestdən",
    past_paper: "Keçmiş imtahanlardan",
  }

  const sortLabels: Record<Sort, string> = {
    newest: "Yeni əvvəl",
    oldest: "Eski əvvəl",
    "xp-desc": "XP (≥)",
    "xp-asc": "XP (≤)",
  }

  // Category rules:
  //   Global/all → every published level (JUNIOR + SENIOR + BOTH)
  //   Junior     → JUNIOR + BOTH (shared)
  //   Senior     → SENIOR + BOTH (shared)
  //   BOTH       → only BOTH-level questions
  let query = supabase
    .from("questions")
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, source, level, source_type, source_year, source_problem_number, source_contest_id, is_published, created_at",
    )
    .eq("is_published", true)
    .order("created_at", { ascending: false })

  if (search) {
    query = query.or(`title.ilike.%${search}%,statement.ilike.%${search}%`)
  }

  if (level === "JUNIOR" || level === "SENIOR") {
    query = query.in("level", [level, "BOTH"])
  } else if (level === "BOTH") {
    query = query.eq("level", "BOTH")
  }
  // level === "all" → no level filter (Global: every published level)

  if (difficulty !== "all") {
    query = query.eq("difficulty", difficulty)
  }

  if (sourceType !== "all") {
    query = query.eq("source_type", sourceType)
  }

  if (rawTopic) {
    query = query.ilike("topic", `%${rawTopic}%`)
  }

  if (starred) {
    query = favoriteIds.size
      ? query.in("id", [...favoriteIds])
      : query.eq("id", "00000000-0000-0000-0000-000000000000")
  }

  const offset = (page - 1) * PAGE_SIZE
  if (!starred) {
    query = query.range(offset, offset + PAGE_SIZE - 1)
  }

  const questionsResult = await safeSupabaseCall<{
    data: QuestionRow[]
    error: unknown
  }>(query, "questions")

  const questions: QuestionRow[] = questionsResult?.data ?? []
  const progressResult =
    session && questions.length > 0
      ? await safeSupabaseCall<{
          data: UserProgressRow[]
          error: unknown
        }>(
          supabase
            .from("user_progress")
            .select("question_id, status")
            .eq("user_id", session.user.id)
            .in(
              "question_id",
              questions.map((question) => question.id),
            ),
          "user progress",
        )
      : null
  const progress: UserProgressRow[] = progressResult?.data ?? []
  if (questionsResult?.error) {
    console.error("Error fetching problemset questions:", questionsResult.error)
  }
  if (progressResult?.error) {
    console.error("Error fetching problemset progress:", progressResult.error)
  }

  if (userId && !starred && questions.length > 0) {
    const favoritesResult = await safeSupabaseCall<{
      data: { question_id: string }[] | null
      error: unknown
    }>(
      supabase
        .from("question_favorites")
        .select("question_id")
        .eq("user_id", userId)
        .in("question_id", questions.map((question) => question.id)),
      "problem favorites",
    )
    if (!favoritesResult || favoritesResult.error) {
      if (favoritesResult?.error) {
        console.error("Error fetching problem favorites:", favoritesResult.error)
      }
      favoriteLoadError = true
    } else {
      favoriteIds = new Set((favoritesResult.data ?? []).map((favorite) => favorite.question_id))
    }
  }

  // Build progress map: question_id -> status
  const progressByQuestion = new Map<string, string>()
  for (const p of progress) {
    progressByQuestion.set(p.question_id, p.status)
  }

  // Determine status for each question
  const questionsWithStatus = questions.map((q) => {
    const prog = progressByQuestion.get(q.id)
    const qStatus: "solved" | "attempted" | "unsolved" = prog === "completed"
      ? "solved"
      : prog === "started"
        ? "attempted"
        : "unsolved"
    return { ...q, status: qStatus }
  })

  // Apply status filter (client-side since it needs joined progress data)
  let filtered = questionsWithStatus
  if (status !== "all") {
    filtered = filtered.filter((q) => q.status === status)
  }

  // Sort
  filtered.sort((a, b) => {
    if (sort === "newest") {
      return new Date(b.created_at ?? "").getTime() - new Date(a.created_at ?? "").getTime()
    }
    if (sort === "oldest") {
      return new Date(a.created_at ?? "").getTime() - new Date(b.created_at ?? "").getTime()
    }
    if (sort === "xp-desc") {
      return difficultyXp(b.difficulty) - difficultyXp(a.difficulty)
    }
    if (sort === "xp-asc") {
      return difficultyXp(a.difficulty) - difficultyXp(b.difficulty)
    }
    return 0
  })

  // Paginate after client-side filtering
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const pageOffset = (currentPage - 1) * PAGE_SIZE
  const paginated = filtered.slice(pageOffset, pageOffset + PAGE_SIZE)

  // Collect topics for filter dropdown
  const topicSet = new Set<string>()
  for (const q of questions) {
    if (q.topic) topicSet.add(q.topic)
  }
  const topics = Array.from(topicSet).sort()

  const statusLabels: Record<Status, string> = {
    all: "Hər status",
    solved: "Həll edilib",
    attempted: "Cəhd edilib",
    unsolved: "Həll edilməyib",
  }

  function buildUrl(
    overrides: { page?: number },
    filters: {
      search?: string
      difficulty?: string
      level?: string
      sourceType?: string
      topic?: string
      status?: string
      sort?: string
      division?: string
      starred?: boolean
    },
  ) {
    const params = new URLSearchParams()
    if (overrides.page) params.set("page", String(overrides.page))
    if (filters.search) params.set("search", filters.search)
    if (filters.difficulty && filters.difficulty !== "all")
      params.set("difficulty", filters.difficulty)
    if (filters.level && filters.level !== "all") params.set("level", filters.level)
    if (filters.division && filters.division !== "all")
      params.set("division", filters.division)
    if (filters.sourceType && filters.sourceType !== "all")
      params.set("source_type", filters.sourceType)
    if (filters.topic) params.set("topic", filters.topic)
    if (filters.status && filters.status !== "all") params.set("status", filters.status)
    if (filters.sort && filters.sort !== "newest") params.set("sort", filters.sort)
    if (filters.starred) params.set("starred", "true")
    return `/problems?${params.toString()}`
  }

  return (
    <PageShell>
      <PageSection size="xl" className="bg-surface-reading">
        <header className="mb-12 flex items-center gap-4">
          <ProblemsetLogo className="h-16 w-16 sm:h-20 sm:w-20" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Məsələ toplusu
            </h1>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Fizika Platformasında dərc edilmiş bütün məsələlər burada toplanıb.
              İstədiyiniz məsələni seçin, şərtini oxuyun və cavabınızı göndərin.
            </p>
          </div>
        </header>

        {/* Controls bar */}
        <form method="get" className="flex flex-wrap gap-3 items-end mb-6 border-b border-border pb-4">
          <div className="relative flex-1 md:w-96 min-w-[220px]">
            <input
              type="search"
              name="search"
              defaultValue={search}
              placeholder="Sual axtarış (başlıq və mətn)"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
          </div>

          <select
            name="level"
            defaultValue={level}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[150px]"
          >
            <option value="all">{levelLabels.all}</option>
            <option value="JUNIOR">{levelLabels.JUNIOR}</option>
            <option value="SENIOR">{levelLabels.SENIOR}</option>
            <option value="BOTH">{levelLabels.BOTH}</option>
          </select>

          <select
            name="difficulty"
            defaultValue={difficulty}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[140px]"
          >
            <option value="all">Bütün çətinlik səviyyələri</option>
            <option value="easy">Asan</option>
            <option value="medium">Orta</option>
            <option value="hard">Çətin</option>
          </select>

          <select
            name="source_type"
            defaultValue={sourceType}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[140px]"
          >
            <option value="all">{sourceLabels.all}</option>
            <option value="original">{sourceLabels.original}</option>
            <option value="contest">{sourceLabels.contest}</option>
            <option value="past_paper">{sourceLabels.past_paper}</option>
          </select>

          <select
            name="topic"
            defaultValue={rawTopic}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[140px]"
          >
            <option value="">Bütün mövzular</option>
            {topics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>

          <select
            name="status"
            defaultValue={status}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[130px]"
          >
            <option value="all">{statusLabels.all}</option>
            <option value="solved">{statusLabels.solved}</option>
            <option value="attempted">{statusLabels.attempted}</option>
            <option value="unsolved">{statusLabels.unsolved}</option>
          </select>

          {userId && (
            <select
              name="starred"
              defaultValue={starred ? "true" : "false"}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[160px]"
            >
              <option value="false">Təyinlər: Hamısı</option>
              <option value="true">Yalnız təyin edilmişlər</option>
            </select>
          )}

          <select
            name="sort"
            defaultValue={sort}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 min-w-[130px]"
          >
            <option value="newest">{sortLabels.newest}</option>
            <option value="oldest">{sortLabels.oldest}</option>
            <option value="xp-desc">{sortLabels["xp-desc"]}</option>
            <option value="xp-asc">{sortLabels["xp-asc"]}</option>
          </select>

          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              {filtered.length} məsələ
            </span>
            <button
              type="submit"
              className="rounded-md border border-input px-3 py-2 text-sm font-medium text-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Göstər
            </button>
            <Link
              href="/problems"
              className="rounded-md border border-input px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              Sıfırla
            </Link>
          </div>
        </form>

        {favoriteLoadError && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            Təyinləri yükləmək olmadı.
          </p>
        )}

        {/* Problems table */}
        <div className="overflow-x-auto">
          <table className="table-fixed w-full border-collapse border border-border">
            <thead>
              <tr className="text-xs uppercase text-muted-foreground bg-surface">
                <th className="px-4 py-3 text-left font-medium text-foreground">Sual</th>
                <th className="px-4 py-3 text-left font-medium">Mövzu</th>
                <th className="px-4 py-3 text-center font-medium">Səviyyə</th>
                <th className="px-4 py-3 text-center font-medium">Kateqoriya</th>
                <th className="px-4 py-3 text-center font-medium">Mənbə</th>
                <th className="px-4 py-3 text-center font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Əməliyyat</th>
              </tr>
            </thead>
            <tbody>
              {paginated.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    Məsələ tapılmadı.
                    {search || difficulty !== "all" || level !== "all" || sourceType !== "all" || rawTopic || status !== "all" || sort !== "newest" ? (
                      <>
                        <br />
                        <Link
                          href={buildUrl({ page: 1 }, { search: "", difficulty: "all", level: "all", sourceType: "all", topic: "", status: "all", sort: "newest", division: "", starred: false })}
                          className="mt-4 inline-block text-sm text-accent underline hover:text-accent-foreground transition-colors"
                        >
                          Bütün filtri sıfırla
                        </Link>
                      </>
                    ) : null}
                  </td>
                </tr>
              ) : (
                paginated.map((question, index) => {
                  const qStatus = question.status
                  const isSolved = qStatus === "solved"
                  const sourceTxt = sourceLabel(question.source_type)
                  const returnTo = buildUrl(
                    { page: currentPage },
                    {
                      search,
                      difficulty,
                      level,
                      sourceType,
                      topic: rawTopic,
                      status,
                      sort,
                      division: rawDivision,
                      starred,
                    },
                  )
                  const navigationParams = new URLSearchParams({
                    returnTo,
                  })
                  if (paginated[index - 1]) {
                    navigationParams.set("previousProblemId", paginated[index - 1].id)
                  }
                  if (paginated[index + 1]) {
                    navigationParams.set("nextProblemId", paginated[index + 1].id)
                  }
                  const questionHref = `/problems/${encodeURIComponent(
                    question.id,
                  )}?${navigationParams.toString()}`
                  const sourceParts: React.ReactNode[] = [sourceTxt]
                  if (question.source_year) {
                    sourceParts.push(
                      <span key="y" className="block">
                        {question.source_year}
                      </span>
                    )
                  }
                  if (question.source_contest_id) {
                    sourceParts.push(
                      <span key="c" className="block">
                        kontest #{question.source_contest_id.slice(0, 8)}
                      </span>
                    )
                  }
                  return (
                    <tr
                      key={question.id}
                      className={cn(
                        "border-b border-border transition-colors group",
                        isSolved ? "bg-surface-elevated hover:bg-surface-muted" : "hover:bg-surface/50",
                      )}
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-start gap-2">
                          <Link
                            href={questionHref}
                            className="font-medium text-foreground hover:text-accent transition-colors"
                            title={question.title}
                          >
                            {question.title}
                          </Link>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-xs text-muted-foreground block">
                          {question.topic ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <Badge variant={difficultyVariant(question.difficulty)} className="text-xs">
                          {difficultyLabel(question.difficulty)}
                        </Badge>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <Badge variant="outline" className="text-xs">
                          {question.level}
                        </Badge>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className="text-xs text-muted-foreground">
                          {sourceParts}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <Badge variant={statusVariant(qStatus)} className="text-xs">
                          {statusLabel(qStatus)}
                        </Badge>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <div className="flex items-center justify-end gap-3">
                          {userId && (
                            <FavoriteStarButton
                              favoriteUrl={`/api/problems/${encodeURIComponent(question.id)}/favorite`}
                              isFavorited={favoriteIds.has(question.id)}
                            />
                          )}
                          <Link
                            href={questionHref}
                            className="text-xs font-medium text-accent hover:underline transition-colors"
                          >
                            Bax
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-8 flex items-center justify-between">
            <div className="text-sm text-muted-foreground">
              Səhifə {currentPage} / {totalPages} · {filtered.length} məsələ
            </div>
            <div className="flex gap-1">
              {currentPage > 1 && (
                <Link
                  href={buildUrl({ page: currentPage - 1 }, { search, difficulty, level, sourceType, topic: rawTopic, status, sort, division: rawDivision, starred })}
                  className="px-3 py-2 border border-input rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Əvvəlki
                </Link>
              )}
              {currentPage < totalPages && (
                <Link
                  href={buildUrl({ page: currentPage + 1 }, { search, difficulty, level, sourceType, topic: rawTopic, status, sort, division: rawDivision, starred })}
                  className="px-3 py-2 border border-input rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Növbəti
                </Link>
              )}
            </div>
          </div>
        )}
      </PageSection>
    </PageShell>
  )
}
