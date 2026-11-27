import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { parseRfoFiles } from "@/lib/rfo-files"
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
    year?: number
    label?: string
    files?: unknown
    is_active?: boolean
  } = {}

  if (data.year !== undefined) {
    const year = Number(data.year)
    if (!Number.isInteger(year) || year < 1) {
      return NextResponse.json({ error: "İl düzgün göstərilməyib." }, { status: 400 })
    }
    updates.year = year
  }
  if (data.label !== undefined) {
    if (typeof data.label !== "string" || !data.label.trim()) {
      return NextResponse.json({ error: "Etiket düzgün göstərilməyib." }, { status: 400 })
    }
    updates.label = data.label.trim()
  }
  if (data.isActive !== undefined) {
    if (typeof data.isActive !== "boolean") {
      return NextResponse.json({ error: "Aktivlik dəyəri düzgün deyil." }, { status: 400 })
    }
    updates.is_active = data.isActive
  }
  if (data.files !== undefined) {
    const files = parseRfoFiles(data.files)
    if (files === null) {
      return NextResponse.json({ error: "Faylların JSON məlumatı düzgün deyil." }, { status: 400 })
    }
    updates.files = files ? JSON.parse(files) : []
  }
  if (!Object.keys(updates).length) {
    return NextResponse.json({ error: "Yenilənəcək məlumat yoxdur." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: year, error } = await supabase
    .from("rfo_years")
    .update(updates)
    .eq("id", (await params).id)
    .select("id, year, label, files, is_active, created_at")
    .maybeSingle()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "Bu il artıq mövcuddur." }, { status: 409 })
    }
    console.error("Error updating RFO year:", error)
    return NextResponse.json({ error: "İmtahan ilini yeniləmək olmadı." }, { status: 500 })
  }
  if (!year) {
    return NextResponse.json({ error: "İmtahan ili tapılmadı." }, { status: 404 })
  }
  return NextResponse.json({
    id: year.id,
    year: year.year,
    label: year.label,
    files:
      typeof year.files === "string"
        ? year.files
        : JSON.stringify(year.files ?? []),
    isActive: year.is_active,
    createdAt: year.created_at,
  })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const supabase = createClient(await cookies())
  const { error, count } = await supabase
    .from("rfo_years")
    .delete({ count: "exact" })
    .eq("id", (await params).id)
  if (error) {
    console.error("Error deleting RFO year:", error)
    return NextResponse.json({ error: "İmtahan ilini silmək olmadı." }, { status: 500 })
  }
  if (!count) {
    return NextResponse.json({ error: "İmtahan ili tapılmadı." }, { status: 404 })
  }
  return NextResponse.json({ success: true })
}
