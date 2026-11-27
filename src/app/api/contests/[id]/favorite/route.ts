import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params
  const session = await getAuthSession()
  if (!session || session.user.role !== "user") {
    return NextResponse.json(
      { error: "Kontestə təyin etmək üçün daxil olmalısınız." },
      { status: 401 },
    )
  }

  const supabase = createClient(await cookies())

  // Verify the contest exists
  const { data: contest, error: contestError } = await supabase
    .from("contests")
    .select("id")
    .eq("id", id)
    .maybeSingle()
  if (contestError) {
    console.error("Error checking contest:", contestError)
    return NextResponse.json({ error: "Kontest yoxlanıla bilmədi." }, { status: 500 })
  }
  if (!contest) {
    return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  }

  // Check if already favorited
  const { data: existing } = await supabase
    .from("contest_favorites")
    .select("id")
    .eq("user_id", session.user.id)
    .eq("contest_id", id)
    .maybeSingle()

  if (existing) {
    // Remove favorite
    const { error } = await supabase
      .from("contest_favorites")
      .delete()
      .eq("user_id", session.user.id)
      .eq("contest_id", id)
    if (error) {
      console.error("Error removing contest favorite:", error)
      return NextResponse.json({ error: "Təyin alınanı silmək olmadı." }, { status: 500 })
    }
    return NextResponse.json({ favorited: false })
  }

  // Add favorite
  const { error } = await supabase
    .from("contest_favorites")
    .insert({ user_id: session.user.id, contest_id: id })
  if (error) {
    console.error("Error adding contest favorite:", error)
    return NextResponse.json({ error: "Təyin etmək olmadı." }, { status: 500 })
  }
  return NextResponse.json({ favorited: true })
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params
  const session = await getAuthSession()
  if (!session || session.user.role !== "user") {
    return NextResponse.json({ favorited: false })
  }

  const supabase = createClient(await cookies())
  const { data: existing } = await supabase
    .from("contest_favorites")
    .select("id")
    .eq("user_id", session.user.id)
    .eq("contest_id", id)
    .maybeSingle()

  return NextResponse.json({ favorited: Boolean(existing) })
}
