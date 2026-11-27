import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const params = request.nextUrl.searchParams
  const yearId = params.get("yearId")
  const search = params.get("search")?.trim()
  const supabase = createClient(await cookies())

  let query = supabase
    .from("rfo_stages")
    .select(
      "id, year_id, stage, description, is_active, created_at, year:rfo_years(id, year, label, is_active)",
    )
    .order("created_at", { ascending: true })
  if (!isAdmin) {
    query = query.eq("is_active", true).eq("year.is_active", true)
  }
  if (yearId) query = query.eq("year_id", yearId)
  if (search) {
    query = query.ilike("stage", `%${search.slice(0, 100)}%`)
  }

  const { data: stages, error } = await query
  if (error) {
    console.error("Error fetching RFO stages:", error)
    return NextResponse.json(
      { error: "İmtahan mərhələlərini yükləmək olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json(
    (stages ?? []).map((stage) => ({
      id: stage.id,
      yearId: stage.year_id,
      stage: stage.stage,
      ...(isAdmin
        ? {
            description: stage.description,
            isActive: stage.is_active,
            createdAt: stage.created_at,
            year: stage.year,
          }
        : {}),
    })),
  )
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
  const yearId = typeof data.yearId === "string" ? data.yearId.trim() : ""
  const stage = typeof data.stage === "string" ? data.stage.trim() : ""
  if (!yearId || !stage) {
    return NextResponse.json({ error: "İl və mərhələ tələb olunur." }, { status: 400 })
  }
  if (
    (data.description !== undefined &&
      data.description !== null &&
      typeof data.description !== "string") ||
    (data.isActive !== undefined && typeof data.isActive !== "boolean")
  ) {
    return NextResponse.json(
      { error: "Mərhələnin məlumatları düzgün göstərilməyib." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  const { data: created, error } = await supabase
    .from("rfo_stages")
    .insert({
      year_id: yearId,
      stage,
      description:
        typeof data.description === "string" ? data.description.trim() || null : null,
      is_active: typeof data.isActive === "boolean" ? data.isActive : true,
    })
    .select("id, year_id, stage, description, is_active, created_at")
    .single()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu mərhələ həmin il üçün artıq mövcuddur." },
        { status: 409 },
      )
    }
    console.error("Error creating RFO stage:", error)
    return NextResponse.json(
      { error: "İmtahan mərhələsini yaratmaq olmadı." },
      { status: 500 },
    )
  }
  return NextResponse.json(
    {
      id: created.id,
      yearId: created.year_id,
      stage: created.stage,
      description: created.description,
      isActive: created.is_active,
      createdAt: created.created_at,
    },
    { status: 201 },
  )
}
