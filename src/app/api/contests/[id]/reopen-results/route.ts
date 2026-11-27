import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(_request: Request, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const { id } = await params
  const supabase = createClient(await cookies())
  const { data, error } = await supabase.rpc(
    "reopen_contest_rewards_with_audit",
    { p_contest_id: id },
  )
  const message =
    error?.message ??
    (typeof data === "object" && data !== null &&
    "errorMessage" in data && typeof data.errorMessage === "string"
      ? data.errorMessage
      : "")
  if (message) {
    if (message.includes("CONTEST_NOT_FOUND")) {
      return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
    }
    if (message.includes("LATER_CONTEST_REWARDS_EXIST")) {
      return NextResponse.json(
        {
          error:
            "Bu iştirakçıların daha sonrakı kontest nəticələri mövcuddur. Reytinq tarixçəsini zədələməmək üçün bu nəticəni avtomatik geri açmaq olmaz.",
        },
        { status: 409 },
      )
    }
    if (
      message.includes("CONTEST_NOT_FINALIZED") ||
      message.includes("CONTEST_NOT_FINALIZED_FOR_PROGRESSION")
    ) {
      return NextResponse.json(
        { error: "Kontest yekunlaşdırılmayıb." },
        { status: 409 },
      )
    }
    if (data && typeof data === "object" && "success" in data && data.success === false) {
      console.error("Could not reopen contest rewards for correction:", {
        contestId: id,
        message,
        runId: "runId" in data ? data.runId : undefined,
      })
    } else {
      console.error("Could not reopen contest rewards for correction:", error)
    }
    return NextResponse.json(
      { error: `Kontest nəticələrini düzəliş üçün açmaq olmadı (${message}).` },
      { status: 500 },
    )
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    console.error("Contest correction returned an invalid result:", { contestId: id, data })
    return NextResponse.json(
      { error: "Düzəliş əməliyyatı etibarlı nəticə qaytarmadı." },
      { status: 502 },
    )
  }
  if ("success" in data && data.success === false) {
    console.error("Contest correction failed:", { contestId: id, data })
    return NextResponse.json(
      { error: "Kontest nəticələrini düzəliş üçün açmaq olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json({ reopened: true, ...(data ?? {}) })
}
