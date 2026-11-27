import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { ProblemsetLogo } from "@/components/problems/problemset-logo"
import { Badge } from "@/components/ui/badge"
import { FavoriteStarButton } from "@/components/ui/favorite-star-button"
import Link from "next/link"
import { withTimeout, getAuthSession } from "@/lib/auth"
import { cn } from "@/lib/cn"
import { createClient } from "@/utils/supabase/server"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"

const DEFAULT_PAGE_SIZE = 25
const PAGE_SIZE_OPTIONS = [20, 25, 50] as const

async function safeSupabaseCall<T>(promise: unknown, label = "supabase"): Promise<T | null> {
  try {
    return await withTimeout(promise as Promise<T>, 5_000)
  } catch (err) {
    console.error(`Problemset query failed [${label}]:`, err)
    return null
  }
}

type Level = "all" | "JUNIOR" | "SENIOR" | "BOTH"
type Difficulty = "all" | "easy" | "medium" | "hard"
type SourceType = "all" | "original" | "contest" | "past_paper"

type QuestionRow = {
  id: string
  title: string
  statement: string
  topic: string | null
  difficulty: string | null
  question_type: string | null
  image_url: string | null
  source: string | null
  level: string | null
  source_type: string | null
  source_year: number | null
  source_problem_number: string | number | null
  source_contest_id: string | null
  is_published: boolean
  created_at: string | null
}

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

export default async function ProblemSetPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const supabase = createClient(await cookies())

  // Solved status is fetched only for the current page below.
  const session = await getAuthSession()
  const userId = session?.user.role === "user" ? session.user.id : null
  const starred = Boolean(userId && firstValue(params.starred) === "true")
  let solvedIds = new Set<string>()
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
      "problemset favorites",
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
  const division = firstValue(params.division)
  const divisionLevel =
    division === "junior" ? "JUNIOR" : division === "senior" ? "SENIOR" : null
  const rawLevel = firstValue(params.level)
  const level: Level = divisionLevel
    ? divisionLevel
    : ["JUNIOR", "SENIOR", "BOTH"].includes(rawLevel)
      ? rawLevel as Level
      : "all"
  const rawSourceType = firstValue(params.source_type)
  const sourceType: SourceType = ["original", "contest", "past_paper"].includes(rawSourceType)
    ? rawSourceType as SourceType
    : "all"
  const rawTopic = firstValue(params.topic).slice(0, 100)
  const page = Math.max(1, Number.parseInt(firstValue(params.page), 10) || 1)
  const rawPageSize = Number.parseInt(firstValue(params.limit), 10)
  const pageSize = PAGE_SIZE_OPTIONS.includes(rawPageSize as (typeof PAGE_SIZE_OPTIONS)[number])
    ? rawPageSize
    : DEFAULT_PAGE_SIZE
  const rawSort = firstValue(params.sort)
  const sort = ["created", "title", "difficulty"].includes(rawSort) ? rawSort : "created"

  // Category rules:
  //   Global/all → every published level (JUNIOR + SENIOR + BOTH)
  //   Junior     → JUNIOR + BOTH (shared)
  //   Senior     → SENIOR + BOTH (shared)
  //   BOTH       → only BOTH-level questions
  let query = supabase
    .from("questions")
    .select(
      "id, title, statement, topic, difficulty, question_type, image_url, source, level, source_type, source_year, source_problem_number, source_contest_id, is_published, created_at",
      { count: "exact" },
    )
    .eq("is_published", true)

  if (sort === "title") {
    query = query.order("title", { ascending: true }).order("id", { ascending: true })
  } else if (sort === "difficulty") {
    query = query.order("difficulty", { ascending: true }).order("id", { ascending: false })
  } else {
    query = query.order("created_at", { ascending: false }).order("id", { ascending: false })
  }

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

  const offset = (page - 1) * pageSize
  query = query.range(offset, offset + pageSize - 1)

  // questions and topics are independent — fetch in parallel.
  const [questionsResult, allTopicsResult] = await Promise.all([
    safeSupabaseCall<{
      data: QuestionRow[]
      error: unknown
      count: number
    }>(query),
    safeSupabaseCall<{
      data: { topic: string }[]
      error: unknown
    }>(
      supabase
        .from("questions")
        .select("topic")
        .eq("is_published", true)
        .not("topic", "is", null),
    ),
  ])
  const questions: QuestionRow[] = questionsResult?.data ?? []
  const count = questionsResult?.count ?? 0
  if (questionsResult?.error) {
    console.error("Error fetching problemset questions:", questionsResult.error)
  }

  if (session && questions.length) {
    const progressResult = await safeSupabaseCall<{
      data: { question_id: string }[] | null
      error: unknown
    }>(
      supabase
        .from("user_progress")
        .select("question_id")
        .eq("user_id", session.user.id)
        .eq("status", "completed")
        .in("question_id", questions.map((question) => question.id)),
    )
    if (progressResult?.data) {
      solvedIds = new Set(progressResult.data.map((progress) => progress.question_id))
    }
  }

  if (userId && !starred && questions.length) {
    const favoritesResult = await safeSupabaseCall<{
      data: { question_id: string }[] | null
      error: unknown
    }>(
      supabase
        .from("question_favorites")
        .select("question_id")
        .eq("user_id", userId)
        .in("question_id", questions.map((question) => question.id)),
      "problemset favorites",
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

  const totalPages = Math.max(1, Math.ceil(count / pageSize))
  if (count > 0 && page > totalPages) {
    redirect(buildUrl(
      { page: totalPages },
      { search, difficulty, level, sourceType, topic: rawTopic, limit: pageSize, sort, starred },
    ))
  }
  const topics = Array.from(
    new Set((allTopicsResult?.data ?? []).map((row) => topicDisplay(row.topic))),
  ).sort()

  function topicDisplay(topic: string | null) {
    return topic ?? ""
  }

  const levelLabels: Record<Level, string> = {
    all: "Hər iki kateqoriya",
    JUNIOR: "Junior",
    SENIOR: "Senior",
    BOTH: "Həm ikisi (BOTH)",
  }

  const sourceLabels: Record<SourceType, string> = {
    all: "Bütün mənbələr",
    original: "Original",
    contest: "Kontestdən",
    past_paper: "Keçmiş imtahanlardan",
  }

  return (
    <PageShell>
      <PageSection size="xl">
        <header className="mb-8 flex items-center gap-4 border-b border-border pb-6">
          <ProblemsetLogo className="h-16 w-16 sm:h-20 sm:w-20" />
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Problem Cəməsi
          </h1>
        </header>

        {/* Controls bar */}
        <form method="get" className="flex flex-wrap gap-3 items-end mb-8 border-b border-border pb-4">
          <input type="hidden" name="page" value="1" />
          <div className="relative flex-1 md:w-80 min-w-[200px]">
            <input
              type="search"
              name="search"
              placeholder="Sual axtarış (başlıq və mətn)"
              defaultValue={search}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </div>

          <select
            name="level"
            defaultValue={level}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="all">{levelLabels.all}</option>
            <option value="JUNIOR">{levelLabels.JUNIOR}</option>
            <option value="SENIOR">{levelLabels.SENIOR}</option>
            <option value="BOTH">{levelLabels.BOTH}</option>
          </select>

          <select
            name="difficulty"
            defaultValue={difficulty}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="all">Bütün çətinlik səviyyələri</option>
            <option value="easy">Asan</option>
            <option value="medium">Orta</option>
            <option value="hard">Çətin</option>
          </select>

          <select
            name="source_type"
            defaultValue={sourceType}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="all">{sourceLabels.all}</option>
            <option value="original">{sourceLabels.original}</option>
            <option value="contest">{sourceLabels.contest}</option>
            <option value="past_paper">{sourceLabels.past_paper}</option>
          </select>

          <select
            name="topic"
            defaultValue={rawTopic}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="">Bütün mövzular</option>
            {topics.map((topic) => (
              <option key={topic} value={topic}>
                {topic}
              </option>
            ))}
          </select>

          {userId && (
            <select
              name="starred"
              defaultValue={starred ? "true" : "false"}
              className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            >
              <option value="false">Təyinlər: Hamısı</option>
              <option value="true">Yalnız təyin edilmişlər</option>
            </select>
          )}

          <select
            name="limit"
            defaultValue={String(pageSize)}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            aria-label="Səhifə ölçüsü"
          >
            {PAGE_SIZE_OPTIONS.map((option) => (
              <option key={option} value={option}>{option} məsələ</option>
            ))}
          </select>

          <select
            name="sort"
            defaultValue={sort}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
            aria-label="Məsələləri sırala"
          >
            <option value="created">Ən yenilər</option>
            <option value="title">Başlıq</option>
            <option value="difficulty">Çətinlik</option>
          </select>

          <div className="ml-auto flex gap-2">
            <span className="text-xs text-muted-foreground">
              {questions.length} məsələ
            </span>
            <button
              type="submit"
              className="rounded-md border border-input px-3 py-1 text-sm hover:bg-accent"
            >
              Filtrlə
            </button>
          </div>
        </form>

        {favoriteLoadError && (
          <p role="alert" className="mb-4 text-sm text-destructive">
            Təyinləri yükləmək olmadı.
          </p>
        )}

        {/* Category rules hint */}
        <div className="mb-6 rounded-md border border-border/50 bg-muted p-4 text-sm">
          <p className="font-medium text-foreground mb-1">
            Kateqoriya qaydaları:
          </p>
          <ul className="list-disc list-inside text-muted-foreground space-y-1">
            <li>
              <strong>Global (Hər iki kateqoriya):</strong> bütünmışdırayımlanmış
              məsələlər (Junior + Senior + BOTH)
            </li>
            <li>
              <strong>Junior:</strong> yalnız Junior və BOTH (paylaşılmış)
              məsələlər
            </li>
            <li>
              <strong>Senior:</strong> yalnız Senior və BOTH (paylaşılmış)
              məsələlər
            </li>
            <li>
              <strong>BOTH:</strong> yalnız kateqoriyası &quot;BOTH&quot; olan məsələlər
            </li>
          </ul>
        </div>

        {/* Problems table */}
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="table min-w-[820px]">
            <thead>
              <tr>
                <th className="w-24 text-center">ID</th>
                <th>Məsələ</th>
                {userId && <th className="w-16 text-center">Təyin</th>}
                <th className="w-24 text-center">Çətinlik</th>
                <th className="w-28 text-center">Kateqoriya</th>
                <th className="w-36 text-center">Mənbə</th>
                <th className="w-20 text-center">Status</th>
                <th className="w-20 text-center">Xal</th>
              </tr>
            </thead>
            <tbody>
              {questions.length === 0 ? (
                <tr>
                  <td colSpan={userId ? 8 : 7} className="px-6 py-12 text-center text-muted-foreground">
                    Seçilmiş filtrlərə uyğun məsələ tapılmadı
                  </td>
                </tr>
              ) : (
                questions.map((question, index) => {
                  const sourceLabel = (() => {
                    switch (question.source_type) {
                      case "contest": return "Kontestdən"
                      case "past_paper": return "Keçmiş imtahan"
                      case "original": return "Original"
                      default: return "Gösterilməyib"
                    }
                  })()
                  const isSolved = solvedIds.has(question.id)
                  const listUrl = buildUrl(
                    { page },
                    { search, difficulty, level, sourceType, topic: rawTopic, limit: pageSize, sort, starred },
                  )
                  const problemHref = `/problems/${question.id}?returnTo=${encodeURIComponent(listUrl)}${index > 0 ? `&previousProblemId=${encodeURIComponent(questions[index - 1].id)}` : ""}${index < questions.length - 1 ? `&nextProblemId=${encodeURIComponent(questions[index + 1].id)}` : ""}`
                  return (
                    <tr
                      key={question.id}
                      className={cn(
                        "transition-colors",
                        isSolved ? "surface-success hover:bg-surface-success/80" : "hover:bg-muted/50",
                      )}
                    >
                      <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground">
                        {question.source_problem_number || `#${question.id.slice(0, 6).toUpperCase()}`}
                      </td>
                      <td className="px-4 py-3">
                        <Link href={problemHref} className="font-medium text-foreground hover:text-accent">
                          {question.title}
                        </Link>
                        {question.topic && (
                          <p className="mt-1 text-xs text-muted-foreground">{question.topic}</p>
                        )}
                      </td>
                      {userId && (
                        <td className="px-4 py-3 text-center">
                          <FavoriteStarButton
                            favoriteUrl={`/api/problems/${encodeURIComponent(question.id)}/favorite`}
                            isFavorited={favoriteIds.has(question.id)}
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 text-center">
                        <Badge variant="outline" className="text-xs">
                          {question.difficulty}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge variant="outline" className="text-xs">
                          {question.level}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-xs text-muted-foreground block">
                          {sourceLabel}
                        </span>
                        {question.source_year && (
                          <span className="text-xs text-muted-foreground block">
                            {question.source_year}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isSolved ? (
                          <Badge variant="secondary" className="text-xs">Həll olub</Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">Həll olunmayıb</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted-foreground">—</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-sm text-muted-foreground">
              Səhifə {page} / {totalPages} · {count} məsələ
            </div>
            <nav aria-label="Məsələ səhifələri" className="flex flex-wrap items-center gap-1">
              <Link
                href={buildUrl({ page: Math.max(1, page - 1) }, { search, difficulty, level, sourceType, topic: rawTopic, limit: pageSize, sort, starred })}
                aria-disabled={page === 1}
                className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", page === 1 ? "pointer-events-none border-input text-muted-foreground opacity-50" : "border-input text-muted-foreground hover:bg-accent")}
              >
                ← Əvvəlki
              </Link>
              {getPageItems(page, totalPages).map((item) =>
                typeof item === "number" ? (
                  <Link
                    key={item}
                    href={buildUrl({ page: item }, { search, difficulty, level, sourceType, topic: rawTopic, limit: pageSize, sort, starred })}
                    aria-current={item === page ? "page" : undefined}
                    className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", item === page ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-accent")}
                  >
                    {item}
                  </Link>
                ) : (
                  <span key={item} className="px-1 text-muted-foreground" aria-hidden="true">…</span>
                ),
              )}
              <Link
                href={buildUrl({ page: Math.min(totalPages, page + 1) }, { search, difficulty, level, sourceType, topic: rawTopic, limit: pageSize, sort, starred })}
                aria-disabled={page === totalPages}
                className={cn("min-w-9 rounded-md border px-3 py-2 text-center text-sm", page === totalPages ? "pointer-events-none border-input text-muted-foreground opacity-50" : "border-input text-muted-foreground hover:bg-accent")}
              >
                Növbəti →
              </Link>
            </nav>
          </div>
        )}
      </PageSection>
    </PageShell>
  )
}

function buildUrl(
  overrides: { page?: number },
  filters: {
    search?: string
    difficulty?: string
    level?: string
    sourceType?: string
    topic?: string
    limit?: number
    sort?: string
    starred?: boolean
  },
) {
  const params = new URLSearchParams()
  if (overrides.page) params.set("page", String(overrides.page))
  if (filters.search) params.set("search", filters.search)
  if (filters.difficulty && filters.difficulty !== "all") params.set("difficulty", filters.difficulty)
  if (filters.level && filters.level !== "all") params.set("level", filters.level)
  if (filters.sourceType && filters.sourceType !== "all") params.set("source_type", filters.sourceType)
  if (filters.topic) params.set("topic", filters.topic)
  if (filters.limit) params.set("limit", String(filters.limit))
  if (filters.sort && filters.sort !== "created") params.set("sort", filters.sort)
  if (filters.starred) params.set("starred", "true")
  return `/problemset?${params.toString()}`
}

function getPageItems(currentPage: number, totalPages: number) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }
  if (currentPage <= 4) return [1, 2, 3, 4, 5, "end", totalPages] as const
  if (currentPage >= totalPages - 3) {
    return [1, "start", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages] as const
  }
  return [1, "start", currentPage - 1, currentPage, currentPage + 1, "end", totalPages] as const
}
