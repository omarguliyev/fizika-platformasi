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
  const { name, type, description } = body as Record<string, unknown>
  if (
    typeof name !== "string" ||
    !name.trim() ||
    typeof type !== "string" ||
    !type.trim()
  ) {
    return NextResponse.json({ error: "Ad və tip tələb olunur." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: category, error } = await supabase
    .from("categories")
    .update({
      name: name.trim(),
      type: type.trim(),
      description:
        typeof description === "string" && description.trim()
          ? description.trim()
          : null,
    })
    .eq("id", (await params).id)
    .select("id, name, type, description, is_active")
    .maybeSingle()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu kateqoriya artıq mövcuddur." },
        { status: 409 },
      )
    }
    console.error("Error updating category:", error)
    return NextResponse.json(
      { error: "Kateqoriyanı yeniləmək olmadı." },
      { status: 500 },
    )
  }
  if (!category) {
    return NextResponse.json({ error: "Kateqoriya tapılmadı." }, { status: 404 })
  }

  const { is_active, ...result } = category
  return NextResponse.json({ ...result, isActive: is_active })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const supabase = createClient(await cookies())
  const { error, count } = await supabase
    .from("categories")
    .delete({ count: "exact" })
    .eq("id", (await params).id)

  if (error) {
    console.error("Error deleting category:", error)
    return NextResponse.json(
      { error: "Kateqoriyanı silmək olmadı." },
      { status: 500 },
    )
  }
  if (!count) {
    return NextResponse.json({ error: "Kateqoriya tapılmadı." }, { status: 404 })
  }
  return NextResponse.json({ success: true })
}
