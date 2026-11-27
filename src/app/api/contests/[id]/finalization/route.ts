import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { isContestSchemaUnavailable } from "@/lib/contest-schema-errors"
import { createClient } from "@/utils/supabase/server"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const { id } = await params
  const supabase = createClient(await cookies())
  const { data, error } = await supabase
    .from("contest_finalization_runs")
    .select(
      "id, initiated_by, initiated_via, status, failed_step, error_code, error_message, retry_of, started_at, completed_at",
    )
    .eq("contest_id", id)
    .order("started_at", { ascending: false })
    .limit(25)

  if (error) {
    console.error("Could not load contest finalization history:", error)
    return NextResponse.json(
      {
        error: isContestSchemaUnavailable(error)
          ? "Kontest finalizasiya sxemi Supabase-də hazır deyil. supabase/migrations/20261107154703_contest_finalization_reliability.sql migration-ını tətbiq edin və PostgREST sxem keşini yeniləyin."
          : "Yekunlaşdırma tarixçəsini yükləmək olmadı.",
      },
      { status: isContestSchemaUnavailable(error) ? 503 : 500 },
    )
  }
  return NextResponse.json((data ?? []).map((run) => ({
    id: run.id,
    initiatedBy: run.initiated_by,
    initiatedVia: run.initiated_via,
    status: run.status,
    failedStep: run.failed_step,
    errorCode: run.error_code,
    errorMessage: run.error_message,
    retryOf: run.retry_of,
    startedAt: run.started_at,
    completedAt: run.completed_at,
  })))
}
