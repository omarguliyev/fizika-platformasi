import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * POST /api/contests/:id/finish
 *
 * Finalizes a contest and awards its one-time progression rewards.
 *
 * Admin-only.
 */
export async function POST(request: NextRequest, { params }: RouteContext) {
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
  if (
    typeof body !== "object" ||
    body === null ||
    !("addToProblemset" in body) ||
    typeof body.addToProblemset !== "boolean"
  ) {
    return NextResponse.json({ error: "Məsələ toplusu seçimi düzgün deyil." }, { status: 400 })
  }
  const addToProblemset = body.addToProblemset

  const { id } = await params
  const supabase = createClient(await cookies())
  const { data, error } = await supabase.rpc("finalize_contest_rewards_with_audit", {
    p_contest_id: id,
    p_add_to_problemset: addToProblemset,
    p_initiated_via: "manual",
  })

  if (error) {
    const message = error.message
    if (message.includes("CONTEST_NOT_FOUND")) {
      return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
    }
    if (message.includes("CONTEST_HAS_UNGRADED_SUBMISSIONS")) {
      return NextResponse.json(
        { error: "Əvvəlcə bütün əl ilə yoxlanılan həlləri qiymətləndirin." },
        { status: 409 },
      )
    }
    if (
      message.includes("CONTEST_HAS_NO_QUESTIONS") ||
      message.includes("CONTEST_HAS_NO_SCORABLE_POINTS")
    ) {
      return NextResponse.json(
        { error: "Balı olan ən azı bir sual əlavə etmədən kontesti bitirmək mümkün deyil." },
        { status: 400 },
      )
    }
    if (message.includes("CONTEST_REWARD_SETTINGS_NOT_CONFIGURED")) {
      console.error("Contest reward settings are missing:", error)
      return NextResponse.json(
        { error: "Kontest mükafat ayarları tapılmadı. Sistem administratoruna müraciət edin." },
        { status: 503 },
      )
    }
    if (message.includes("CONTEST_NOT_ENDED")) {
      return NextResponse.json(
        { error: "Kontest bitmə vaxtı çatdıqdan sonra yekunlaşdırıla bilər." },
        { status: 409 },
      )
    }
    console.error("Error finalizing contest:", error)
    return NextResponse.json({ error: "Kontesti bitirə bilmədik." }, { status: 500 })
  }

  if (!isRecord(data) || data.success !== true) {
    const finalizationStatus =
      isRecord(data) && typeof data.finalizationStatus === "string"
        ? data.finalizationStatus
        : "FAILED"
    const errorMessage =
      isRecord(data) && typeof data.errorMessage === "string"
        ? data.errorMessage
        : "Yekunlaşdırma xidməti etibarlı nəticə qaytarmadı."
    console.error("Contest finalization did not complete:", {
      contestId: id,
      finalizationStatus,
      errorMessage,
      runId: isRecord(data) ? data.runId : undefined,
    })
    return NextResponse.json(
      {
        error:
          finalizationStatus === "AWAITING_EVALUATION"
            ? "Əvvəlcə bütün əl ilə yoxlanılan həlləri qiymətləndirin."
            : `Kontestin yekunlaşdırılması uğursuz oldu (${errorMessage}).`,
        finalizationStatus,
        runId: isRecord(data) ? data.runId : undefined,
      },
      { status: finalizationStatus === "AWAITING_EVALUATION" ? 409 : 500 },
    )
  }
  if (
    typeof data.participantCount !== "number" ||
    typeof data.xpAwarded !== "number" ||
    typeof data.finalizedAt !== "string"
  ) {
    console.error("Contest finalization returned an incomplete result:", {
      contestId: id,
      data,
    })
    return NextResponse.json(
      { error: "Kontest nəticələri tam hesablanmadı." },
      { status: 502 },
    )
  }

  return NextResponse.json({
    id,
    publicationScheduled: addToProblemset,
    ...data,
  })
}
