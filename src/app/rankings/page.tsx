import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import prisma from "@/lib/prisma"
import {
  SectionHeader,
  SectionTitle,
  SectionDescription,
} from "@/components/ui/section"
import { cookies } from "next/headers"
import Link from "next/link"
import Image from "next/image"
import { cn } from "@/lib/cn"
import { Badge } from "@/components/ui/badge"
import { createClient } from "@/utils/supabase/server"

const PAGE_SIZE = 25

function computeLevel(xp: number) {
  return Math.floor(xp / 1000) + 1
}

function rankBadge(rank: number) {
  switch (rank) {
    case 1: return { variant: "warning" as const, label: "1" }
    case 2: return { variant: "secondary" as const, label: "2" }
    case 3: return { variant: "destructive" as const, label: "3" }
    default: return { variant: "outline" as const, label: String(rank) }
  }
}

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const search = Array.isArray(params.search) ? params.search[0] : (params.search ?? "")
  const requestedSort = Array.isArray(params.sort) ? params.sort[0] : (params.sort ?? "xp-desc")
  const sort = ["xp-desc", "xp-asc", "junior-rating", "senior-rating", "newest", "oldest"]
    .includes(requestedSort)
    ? requestedSort
    : "xp-desc"
  const page = Math.max(1, Number.parseInt(Array.isArray(params.page) ? params.page[0] : (params.page ?? "1"), 10) || 1)
  const supabase = createClient(await cookies())
  let profilesQuery = supabase
    .from("profiles")
    .select(
      "id, username, avatar_url, xp, junior_rating, senior_rating, created_at",
      { count: "exact" },
    )
    .ilike("username", `%${search}%`)

  if (sort === "newest") {
    profilesQuery = profilesQuery.order("created_at", { ascending: false })
  } else if (sort === "oldest") {
    profilesQuery = profilesQuery.order("created_at", { ascending: true })
  } else if (sort === "junior-rating") {
    profilesQuery = profilesQuery
      .order("junior_rating", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: true })
  } else if (sort === "senior-rating") {
    profilesQuery = profilesQuery
      .order("senior_rating", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: true })
  } else {
    profilesQuery = profilesQuery
      .order("xp", { ascending: sort === "xp-asc" })
      .order("created_at", { ascending: true })
  }

  const { data: users, count, error } = await profilesQuery.range(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE - 1,
  )
  if (error) {
    console.error("Could not load XP rankings:", error)
    throw new Error("Reytinq cədvəlini yükləmək olmadı.", { cause: error })
  }

  const total = count ?? 0
  const totalPages = Math.ceil(total / PAGE_SIZE)
  const baseRank = (page - 1) * PAGE_SIZE
  const rankedUsers = users ?? []
  const solveCounts = new Map<string, number>()

  if (rankedUsers.length) {
    const solves = await prisma.contestQuestionSolve.groupBy({
      by: ["userId"],
      where: { userId: { in: rankedUsers.map((user) => user.id) } },
      _count: { _all: true },
    })
    for (const solve of solves) {
      solveCounts.set(solve.userId, solve._count._all)
    }
  }

  return (
    <PageShell>
      <PageSection size="xl">
        <SectionHeader>
          <SectionTitle>Reyting Cədvəli</SectionTitle>
          <SectionDescription>
            Ümumi hesab XP-si, Junior reytinqi və Senior reytinqi ayrı cədvəllərlə göstərilir.
          </SectionDescription>
        </SectionHeader>

        {/* Controls bar */}
        <form method="get" className="flex flex-wrap gap-3 items-end mb-8 border-b border-border pb-4">
          <div className="relative flex-1 md:w-80 min-w-[200px]">
            <input
              type="text"
              name="search"
              placeholder="İstifadəçi axtarış"
              defaultValue={search}
              className="block w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
          </div>

          <select
            name="sort"
            defaultValue={sort}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <option value="xp-desc">XP (ən çox)</option>
            <option value="xp-asc">XP (ən az)</option>
            <option value="junior-rating">Junior reytinqi</option>
            <option value="senior-rating">Senior reytinqi</option>
            <option value="newest">Yeni əvvəl</option>
            <option value="oldest">Köhnə əvvəl</option>
          </select>

          <div className="ml-auto flex gap-2">
            <span className="text-xs text-muted-foreground">
              {total} istifadəçi
            </span>
          </div>
          <button
            type="submit"
            className="rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-accent"
          >
            Göstər
          </button>
        </form>

        {/* Leaderboard table */}
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="w-16 text-center">Yer</th>
                <th className="w-20 text-center">Avatar</th>
                <th>İstifadəçi</th>
                <th className="w-24 text-center">Səviyyə</th>
                <th className="w-28 text-center">XP</th>
                <th className="w-28 text-center">Junior</th>
                <th className="w-28 text-center">Senior</th>
                <th className="w-32 text-center">Həll</th>
              </tr>
            </thead>
            <tbody>
              {!rankedUsers.length ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-muted-foreground">
                    İstifadəçi tapılmadı
                  </td>
                </tr>
              ) : (
                rankedUsers.map((user, index) => {
                  const rank = baseRank + index + 1
                  const level = computeLevel(user.xp)
                  const { variant, label } = rankBadge(rank)
                  const isTop3 = rank <= 3
                  return (
                    <tr
                      key={user.id}
                      className={cn(
                        isTop3 ? "bg-surface-warning/10" : "",
                        index % 2 === 1 ? "bg-surface-muted/30" : "",
                      )}
                    >
                      <td className="px-6 py-4 text-center">
                        <Badge variant={variant} className="text-xs font-bold w-8 h-8 flex items-center justify-center mx-auto">
                          {label}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {user.avatar_url ? (
                          <Image
                            src={user.avatar_url}
                            alt={user.username ?? "İstifadəçi"}
                            width={32}
                            height={32}
                            className="rounded-md border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface-muted text-xs font-medium text-muted-foreground">
                            {(user.username ?? "İ").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <div className="font-medium text-foreground">
                          {user.username ?? "İstifadəçi"}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {new Date(user.created_at).toLocaleDateString("az-AZ")}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className="font-medium text-foreground">
                          {level}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center font-mono tabular-nums">
                        <span className={cn("font-medium", isTop3 ? "text-accent" : "text-accent")}>
                          {user.xp}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center font-mono tabular-nums">
                        {user.junior_rating ?? "—"}
                      </td>
                      <td className="px-6 py-4 text-center font-mono tabular-nums">
                        {user.senior_rating ?? "—"}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className="text-xs font-medium text-muted-foreground">
                          {solveCounts.get(user.id) ?? 0}
                        </span>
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
              Səhifə {page} / {totalPages}
            </div>
            <div className="flex gap-1">
              {page > 1 && (
                <Link
                  href={buildUrl({ page: page - 1, search, sort })}
                  className="px-3 py-2 border border-input rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Əvvəlki
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={buildUrl({ page: page + 1, search, sort })}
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

function buildUrl(overrides: {
  page?: number
  search?: string
  sort?: string
}) {
  const params = new URLSearchParams()
  if (overrides.page) params.set("page", String(overrides.page))
  if (overrides.search !== undefined) params.set("search", overrides.search)
  if (overrides.sort) params.set("sort", overrides.sort)
  return `/rankings?${params.toString()}`
}
