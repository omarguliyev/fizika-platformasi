import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  CONTEST_SCHEMA_ERROR,
  isContestSchemaUnavailable,
} from "@/lib/contest-schema-errors"
import { createServiceClient } from "@/utils/supabase/service"

const numericFields = {
  starterXp: { column: "starter_xp", min: 0, max: 1000, integer: true },
  scoreXpMultiplier: { column: "score_xp_multiplier", min: 0, max: 1000, integer: true },
  positiveRatingXpMultiplier: {
    column: "positive_rating_xp_multiplier",
    min: 0,
    max: 10,
    integer: false,
  },
  maxXp: { column: "max_xp", min: 0, max: 5000, integer: true },
  underperformanceRatingThreshold: {
    column: "underperformance_rating_threshold",
    min: -200,
    max: 0,
    integer: true,
  },
  startingRating: { column: "starting_rating", min: 0, max: 5000, integer: true },
  ratingK: { column: "rating_k", min: 1, max: 200, integer: true },
  ratingScale: { column: "rating_scale", min: 100, max: 1000, integer: true },
  maxRatingChange: { column: "max_rating_change", min: 1, max: 200, integer: true },
  wrongAnswerPenalty: { column: "wrong_answer_penalty", min: 0, max: 1000, integer: true },
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function serializeSettings(row: Record<string, unknown>) {
  return {
    starterXp: row.starter_xp,
    scoreXpMultiplier: row.score_xp_multiplier,
    positiveRatingXpMultiplier: Number(row.positive_rating_xp_multiplier),
    maxXp: row.max_xp,
    underperformanceRatingThreshold: row.underperformance_rating_threshold,
    startingRating: row.starting_rating,
    ratingK: row.rating_k,
    ratingScale: row.rating_scale,
    maxRatingChange: row.max_rating_change,
    wrongAnswerPenalty: Number(row.wrong_answer_penalty ?? 100),
    updatedAt: row.updated_at,
  }
}

async function requireAdmin() {
  const session = await getAuthSession()
  return session?.user.role === "admin" ? session.user : null
}

export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const { data, error } = await createServiceClient()
    .from("contest_reward_settings")
    .select("*")
    .eq("id", true)
    .maybeSingle()
  if (error) {
    console.error("Could not load contest reward settings:", error)
    if (isContestSchemaUnavailable(error)) {
      return NextResponse.json(
        { error: CONTEST_SCHEMA_ERROR, code: error.code },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { error: "Kontest mükafat ayarlarını yükləmək olmadı." },
      { status: 500 },
    )
  }
  if (!data) {
    console.error("Contest reward settings singleton row is missing.")
    return NextResponse.json(
      { error: CONTEST_SCHEMA_ERROR, code: "MISSING_SETTINGS_ROW" },
      { status: 503 },
    )
  }
  return NextResponse.json(serializeSettings(data))
}

export async function PATCH(request: NextRequest) {
  const user = await requireAdmin()
  if (!user) return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }

  const update: Record<string, number | string> = {
    updated_at: new Date().toISOString(),
    updated_by: user.id,
  }
  let fieldCount = 0
  for (const [field, config] of Object.entries(numericFields)) {
    const value = body[field]
    if (value === undefined) continue
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < config.min ||
      value > config.max ||
      (config.integer && !Number.isInteger(value))
    ) {
      return NextResponse.json(
        { error: `Mükafat ayarı düzgün deyil: ${field}.` },
        { status: 400 },
      )
    }
    update[config.column] = value
    fieldCount += 1
  }
  if (fieldCount === 0) {
    return NextResponse.json({ error: "Dəyişdiriləcək ayar yoxdur." }, { status: 400 })
  }

  const { data, error } = await createServiceClient()
    .from("contest_reward_settings")
    .update(update)
    .eq("id", true)
    .select("*")
    .maybeSingle()
  if (error) {
    console.error("Could not update contest reward settings:", error)
    if (isContestSchemaUnavailable(error)) {
      return NextResponse.json(
        { error: CONTEST_SCHEMA_ERROR, code: error.code },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { error: "Kontest mükafat ayarlarını saxlamaq olmadı." },
      { status: 500 },
    )
  }
  if (!data) {
    console.error("Contest reward settings singleton row is missing.")
    return NextResponse.json(
      { error: CONTEST_SCHEMA_ERROR, code: "MISSING_SETTINGS_ROW" },
      { status: 503 },
    )
  }
  return NextResponse.json(serializeSettings(data))
}
