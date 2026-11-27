import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const { id } = await params
  if (!UUID_PATTERN.test(id)) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  const session = await getAuthSession()
  if (!session || session.user.role !== "user") {
    return NextResponse.json(
      { error: "Məsələni təyin etmək üçün daxil olmalısınız." },
      { status: 401 },
    )
  }

  const supabase = createClient(await cookies())
  const { data: question, error: questionError } = await supabase
    .from("questions")
    .select("id")
    .eq("id", id)
    .eq("is_published", true)
    .maybeSingle()
  if (questionError) {
    console.error("Error checking problem favorite:", questionError)
    return NextResponse.json({ error: "Məsələni yoxlamaq olmadı." }, { status: 500 })
  }
  if (!question) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  const { data: existing, error: existingError } = await supabase
    .from("question_favorites")
    .select("question_id")
    .eq("user_id", session.user.id)
    .eq("question_id", id)
    .maybeSingle()
  if (existingError) {
    console.error("Error checking problem favorite:", existingError)
    return NextResponse.json({ error: "Təyin statusunu yoxlamaq olmadı." }, { status: 500 })
  }

  if (existing) {
    const { error } = await supabase
      .from("question_favorites")
      .delete()
      .eq("user_id", session.user.id)
      .eq("question_id", id)
    if (error) {
      console.error("Error removing problem favorite:", error)
      return NextResponse.json({ error: "Təyini silmək olmadı." }, { status: 500 })
    }
    return NextResponse.json({ favorited: false })
  }

  const { error } = await supabase
    .from("question_favorites")
    .insert({ user_id: session.user.id, question_id: id })
  if (error) {
    console.error("Error adding problem favorite:", error)
    return NextResponse.json({ error: "Məsələni təyin etmək olmadı." }, { status: 500 })
  }
  return NextResponse.json({ favorited: true })
}
