import { cookies } from "next/headers"
import { NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getAuthSession()
  if (session?.user.role !== "user") {
    return NextResponse.json(
      { error: "Kontestə qoşulmaq üçün hesabınıza daxil olun." },
      { status: 401 },
    )
  }

  const { id: contestId } = await params
  const supabase = createClient(await cookies())
  const { data: contest, error: contestError } = await supabase
    .from("contests")
    .select("id, ends_at")
    .eq("id", contestId)
    .eq("status", "PUBLISHED")
    .maybeSingle()
  if (contestError) {
    console.error("Error checking contest before enrollment:", contestError)
    return NextResponse.json({ error: "Kontesti yoxlamaq olmadı." }, { status: 500 })
  }
  if (!contest) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  if (contest.ends_at && new Date(contest.ends_at).getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "Bitmiş kontestə yeni iştirakçı kimi qoşulmaq mümkün deyil." },
      { status: 409 },
    )
  }

  const { data: existing, error: existingError } = await supabase
    .from("contest_attempts")
    .select("id")
    .eq("contest_id", contestId)
    .eq("user_id", session.user.id)
    .eq("status", "in_progress")
    .maybeSingle()
  if (existingError) {
    console.error("Error checking contest enrollment:", existingError)
    return NextResponse.json(
      { error: "Kontestə qoşulma vəziyyətini yoxlamaq olmadı." },
      { status: 500 },
    )
  }
  if (existing) return NextResponse.json({ enrolled: true })

  const { error: enrollmentError } = await supabase.from("contest_attempts").insert({
    contest_id: contestId,
    user_id: session.user.id,
    status: "in_progress",
    score: 0,
    max_score: 0,
  })
  if (enrollmentError) {
    if (enrollmentError.code === "23505") {
      return NextResponse.json({ enrolled: true })
    }
    console.error("Error enrolling in contest:", enrollmentError)
    return NextResponse.json({ error: "Kontestə qoşulmaq olmadı." }, { status: 500 })
  }
  return NextResponse.json({ enrolled: true }, { status: 201 })
}
