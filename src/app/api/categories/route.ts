import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const supabase = createClient(await cookies())
  const type = request.nextUrl.searchParams.get("type")
  const search = request.nextUrl.searchParams.get("search")?.trim()

  let query = supabase
    .from("categories")
    .select("id, name, type, description, is_active")
    .order("created_at", { ascending: false })

  if (!isAdmin) query = query.eq("is_active", true)
  if (type) query = query.eq("type", type)
  if (search) query = query.ilike("name", `%${search}%`)

  const { data: categories, error } = await query
  if (error) {
    console.error("Error fetching categories:", error)
    if (error.code === "PGRST205") {
      return NextResponse.json(
        {
          error:
            "Supabase-da kateqoriya cədvəli API-də tapılmadı. Mövcud sxemi və migration tarixçəsini yoxlayın, sonra uyğun migration-ları tətbiq edin və Data API exposure ayarlarını yoxlayın.",
          code: error.code,
        },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { error: "Kateqoriyaları yükləmək olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json(
    (categories ?? []).map(({ is_active, ...category }) => ({
      ...category,
      isActive: is_active,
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
    .insert({
      name: name.trim(),
      type: type.trim(),
      description:
        typeof description === "string" && description.trim()
          ? description.trim()
          : null,
    })
    .select("id, name, type, description, is_active")
    .single()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu kateqoriya artıq mövcuddur." },
        { status: 409 },
      )
    }
    console.error("Error creating category:", error)
    return NextResponse.json(
      { error: "Kateqoriya yaratmaq olmadı." },
      { status: 500 },
    )
  }

  const { is_active, ...result } = category
  return NextResponse.json({ ...result, isActive: is_active }, { status: 201 })
}
