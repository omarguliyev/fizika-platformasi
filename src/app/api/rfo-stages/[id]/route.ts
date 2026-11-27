import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: RouteContext) {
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
  const updates: {
    year_id?: string
    stage?: string
    description?: string | null
    is_active?: boolean
  } = {}
  if (data.yearId !== undefined) {
    if (typeof data.yearId !== "string" || !data.yearId.trim()) {
      return NextResponse.json({ error: "İl düzgün göstərilməyib." }, { status: 400 })
    }
    updates.year_id = data.yearId.trim()
  }
  if (data.stage !== undefined) {
    if (typeof data.stage !== "string" || !data.stage.trim()) {
      return NextResponse.json({ error: "Mərhələ düzgün göstərilməyib." }, { status: 400 })
    }
    updates.stage = data.stage.trim()
  }
  if (data.description !== undefined) {
    if (data.description !== null && typeof data.description !== "string") {
      return NextResponse.json({ error: "Təsvir düzgün göstərilməyib." }, { status: 400 })
    }
    updates.description =
      typeof data.description === "string" ? data.description.trim() || null : null
  }
  if (data.isActive !== undefined) {
    if (typeof data.isActive !== "boolean") {
      return NextResponse.json({ error: "Aktivlik dəyəri düzgün deyil." }, { status: 400 })
    }
    updates.is_active = data.isActive
  }
  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "Yenilənəcək məlumat yoxdur." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: stage, error } = await supabase
    .from("rfo_stages")
    .update(updates)
    .eq("id", (await params).id)
    .select("id, year_id, stage, description, is_active, created_at")
    .maybeSingle()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu mərhələ həmin il üçün artıq mövcuddur." },
        { status: 409 },
      )
    }
    console.error("Error updating RFO stage:", error)
    return NextResponse.json(
      { error: "İmtahan mərhələsini yeniləmək olmadı." },
      { status: 500 },
    )
  }
  if (!stage) {
    return NextResponse.json({ error: "İmtahan mərhələsi tapılmadı." }, { status: 404 })
  }
  return NextResponse.json({
    id: stage.id,
    yearId: stage.year_id,
    stage: stage.stage,
    description: stage.description,
    isActive: stage.is_active,
    createdAt: stage.created_at,
  })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const supabase = createClient(await cookies())
  const { error, count } = await supabase
    .from("rfo_stages")
    .delete({ count: "exact" })
    .eq("id", (await params).id)
  if (error) {
    console.error("Error deleting RFO stage:", error)
    return NextResponse.json({ error: "İmtahan mərhələsini silmək olmadı." }, { status: 500 })
  }
  if (!count) {
    return NextResponse.json({ error: "İmtahan mərhələsi tapılmadı." }, { status: 404 })
  }
  return NextResponse.json({ success: true })
}
