import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { parseRfoFiles } from "@/lib/rfo-files"
import { createClient } from "@/utils/supabase/server"

function mapYear(year: Record<string, unknown>, isAdmin: boolean) {
  const stages = Array.isArray(year.stages) ? year.stages : []
  return {
    id: year.id,
    year: year.year,
    label: year.label,
    ...(isAdmin
      ? {
          isActive: year.is_active,
          files:
            typeof year.files === "string"
              ? year.files
              : JSON.stringify(year.files ?? []),
          createdAt: year.created_at,
          stages: stages.map((stage) => {
            const row = stage as Record<string, unknown>
            return {
              id: row.id,
              yearId: row.year_id,
              stage: row.stage,
              description: row.description,
              isActive: row.is_active,
              createdAt: row.created_at,
            }
          }),
        }
      : {
          stages: stages.map((stage) => {
            const row = stage as Record<string, unknown>
            return {
              id: row.id,
              yearId: row.year_id,
              stage: row.stage,
            }
          }),
        }),
  }
}

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const search = request.nextUrl.searchParams.get("search")?.trim()
  const supabase = createClient(await cookies())
  let query = supabase
    .from("rfo_years")
    .select(
      "id, year, label, files, is_active, created_at, stages:rfo_stages(id, year_id, stage, description, is_active, created_at)",
    )
    .order("year", { ascending: false })

  if (!isAdmin) {
    query = query.eq("is_active", true).eq("stages.is_active", true)
  }
  if (search) {
    if (/^\d{1,4}$/.test(search)) {
      query = query.eq("year", Number(search))
    } else {
      query = query.ilike("label", `%${search.slice(0, 100)}%`)
    }
  }

  const { data: years, error } = await query
  if (error) {
    console.error("Error fetching RFO years:", error)
    return NextResponse.json(
      { error: "İmtahan illərini yükləmək olmadı." },
      { status: 500 },
    )
  }
  return NextResponse.json((years ?? []).map((year) => mapYear(year, isAdmin)))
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
  const year = Number(data.year)
  const files = parseRfoFiles(data.files)
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    files === null ||
    (data.label !== undefined && typeof data.label !== "string") ||
    (data.isActive !== undefined && typeof data.isActive !== "boolean")
  ) {
    return NextResponse.json(
      { error: "İl və faylların JSON məlumatı düzgün göstərilməlidir." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  const { data: created, error } = await supabase
    .from("rfo_years")
    .insert({
      year,
      label:
        typeof data.label === "string" && data.label.trim()
          ? data.label.trim()
          : String(year),
      files: files ? JSON.parse(files) : [],
      is_active: typeof data.isActive === "boolean" ? data.isActive : true,
    })
    .select("id, year, label, files, is_active, created_at")
    .single()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu il artıq mövcuddur." },
        { status: 409 },
      )
    }
    console.error("Error creating RFO year:", error)
    return NextResponse.json(
      { error: "İmtahan ilini yaratmaq olmadı." },
      { status: 500 },
    )
  }
  return NextResponse.json(mapYear({ ...created, stages: [] }, true), {
    status: 201,
  })
}
