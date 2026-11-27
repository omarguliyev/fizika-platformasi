import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  CONTEST_SCHEMA_ERROR,
  isContestFinalizationColumnsUnavailable,
  isContestSchemaUnavailable,
} from "@/lib/contest-schema-errors"
import { getEffectiveContestStatus } from "@/lib/contests"
import { createClient } from "@/utils/supabase/server"

type ContestStatsRow = {
  contest_id: string
  question_count: number | string
  participant_count: number | string
}

function parseDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 100

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin =
    session?.user.role === "admin" &&
    request.nextUrl.searchParams.get("admin") === "1"
  const params = request.nextUrl.searchParams
  const limit = Math.min(Math.max(Number(params.get("limit") ?? DEFAULT_LIMIT), 1), MAX_LIMIT)
  const offset = Math.max(Number(params.get("offset") ?? "0"), 0)

  const supabase = createClient(await cookies())
  const level = params.get("level")
  async function fetchContests(includeFinalizationFields: boolean) {
    const query = includeFinalizationFields
      ? supabase
          .from("contests")
          .select(
            "id, title, description, status, level, starts_at, ends_at, publish_to_problemset, progression_enabled, is_rated, awards_xp, finalized_at, finalization_status, finalization_error, created_by, created_at",
            { count: "exact" },
          )
      : supabase
          .from("contests")
          .select(
            "id, title, description, status, level, starts_at, ends_at, publish_to_problemset, progression_enabled, is_rated, awards_xp, finalized_at, created_by, created_at",
            { count: "exact" },
          )
    let filteredQuery = isAdmin
      ? query
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
      : query
          .order("starts_at", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
    filteredQuery = filteredQuery.range(offset, offset + limit - 1)

    if (!isAdmin) filteredQuery = filteredQuery.in("status", ["PUBLISHED", "COMPLETED"])
    const search = params.get("search")
    if (search) {
      filteredQuery = filteredQuery.ilike("title", `%${search}%`)
    }
    if (level === "JUNIOR" || level === "SENIOR") {
      filteredQuery = filteredQuery.in("level", [level, "BOTH"])
    } else if (level) {
      filteredQuery = filteredQuery.eq("level", level)
    }

    return filteredQuery
  }

  let result = await fetchContests(true)
  if (isContestFinalizationColumnsUnavailable(result.error)) {
    console.warn(
      "Contest finalization columns are unavailable; loading contests without finalization details.",
    )
    result = await fetchContests(false)
  }
  const { data: contests, error, count } = result
  if (error) {
    console.error("Error fetching contests:", error)
    if (isContestSchemaUnavailable(error)) {
      return NextResponse.json(
        { error: CONTEST_SCHEMA_ERROR, code: error.code },
        { status: 503 },
      )
    }
    return NextResponse.json({ error: "Kontestləri yükləmək olmadı." }, { status: 500 })
  }
  if (!contests?.length) {
    const totalCount = count ?? 0
    return NextResponse.json({
      data: [],
      count: totalCount,
      hasMore: offset < totalCount,
    })
  }

  const { data: stats, error: statsError } = await supabase.rpc(
    "get_contest_stats",
    { p_contest_ids: contests.map((contest) => contest.id) },
  )
  if (statsError) {
    console.error("Error fetching contest statistics:", statsError)
    return NextResponse.json(
      { error: "Kontest statistikalarını yükləmək olmadı." },
      { status: 500 },
    )
  }
  const statsByContest = new Map<
    string,
    { questions: number; enrollments: number }
  >()
  for (const item of (stats ?? []) as ContestStatsRow[]) {
    statsByContest.set(item.contest_id, {
      questions: Number(item.question_count),
      enrollments: Number(item.participant_count),
    })
  }

  return NextResponse.json({
    data: contests.map((contest) => ({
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
      publishToProblemset: contest.publish_to_problemset,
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
          : null,
      createdAt: contest.created_at,
      _count: statsByContest.get(contest.id) ?? { questions: 0, enrollments: 0 },
    })),
    count: count ?? 0,
    hasMore: offset + limit < (count ?? 0),
  })
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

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
    typeof data.publishToProblemset === "boolean" ? data.publishToProblemset : true
  const progressionEnabled =
    typeof data.progressionEnabled === "boolean" ? data.progressionEnabled : true
  const isRated = typeof data.isRated === "boolean" ? data.isRated : true
  const awardsXp = typeof data.awardsXp === "boolean" ? data.awardsXp : true
  const startsAt = parseDate(data.startsAt)
  const endsAt = parseDate(data.endsAt)
  if (
    (data.progressionEnabled !== undefined && typeof data.progressionEnabled !== "boolean") ||
    (data.isRated !== undefined && typeof data.isRated !== "boolean") ||
    (data.awardsXp !== undefined && typeof data.awardsXp !== "boolean") ||
    (data.publishToProblemset !== undefined &&
      typeof data.publishToProblemset !== "boolean")
  ) {
    return NextResponse.json(
      { error: "Kontest mükafat və Problemset ayarları düzgün deyil." },
      { status: 400 },
    )
  }
  if (!title || title.length > 120) {
    return NextResponse.json(
      { error: "Kontest adı 1-120 simvol olmalıdır." },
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
  if (description.length > 5000) {
    return NextResponse.json(
      { error: "Kontest təsviri 5000 simvoldan çox ola bilməz." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  const { data: contest, error } = await supabase
    .from("contests")
    .insert({
      title,
      description: description || null,
      level,
      starts_at: startsAt || null,
      ends_at: endsAt || null,
      publish_to_problemset: publishToProblemset,
      progression_enabled: progressionEnabled,
      is_rated: isRated,
      awards_xp: awardsXp,
      created_by: session.user.id,
    })
    .select("id, title, level, publish_to_problemset, progression_enabled, is_rated, awards_xp")
    .single()

  if (error) {
    console.error("Error creating contest:", error)
    if (isContestSchemaUnavailable(error)) {
      return NextResponse.json(
        { error: CONTEST_SCHEMA_ERROR, code: error.code },
        { status: 503 },
      )
    }
    return NextResponse.json({ error: "Kontest yaratmaq olmadı." }, { status: 500 })
  }
  return NextResponse.json({
    id: contest.id,
    title: contest.title,
    level: contest.level,
    publishToProblemset: contest.publish_to_problemset,
    progressionEnabled: contest.progression_enabled,
    isRated: contest.is_rated,
    awardsXp: contest.awards_xp,
  }, { status: 201 })
}
