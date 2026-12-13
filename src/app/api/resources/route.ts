import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  buildResourceTags,
  getResourceCategories,
  normalizeResourceCategories,
  RESOURCE_CATEGORY_TAG_PREFIX,
} from "@/lib/resource-categories"
import { createClient } from "@/utils/supabase/server"
import {
  PAST_PAPER_MIXED_YEAR,
  PAST_PAPER_STAGE_SET,
  PAST_PAPER_TYPE_SET,
} from "@/lib/past-papers"

const resourceTypes = new Set([
  "BOOK",
  "PDF",
  "VIDEO",
  "TEST",
  "ARTICLE",
  "OTHER",
  "PAST_PAPER",
])
const levels = new Set(["JUNIOR", "SENIOR", "BOTH"])
const BUCKET = "resources"
const STORAGE_PREFIX = "educational-pdfs"

function toResource(resource: Record<string, unknown>) {
  const tags = Array.isArray(resource.tags) ? resource.tags : []
  return {
    id: resource.id,
    title: resource.title,
    description: resource.description,
    fileUrl: resource.file_url,
    thumbnailUrl: resource.thumbnail_url,
    category: resource.category,
    categories: getResourceCategories(resource.category, tags),
    topic: resource.topic,
    level: resource.level,
    resourceType: resource.resource_type,
    year: resource.year,
    isMixedYear: resource.is_mixed_year === true,
    stage: resource.stage,
    competitionType: resource.competition_type,
    tags: tags.filter(
      (tag): tag is string =>
        typeof tag === "string" && !tag.startsWith(RESOURCE_CATEGORY_TAG_PREFIX),
    ),
    fileSize: resource.file_size,
    mimeType: resource.mime_type,
    originalFilename: resource.original_filename,
    isActive: resource.is_published,
    createdAt: resource.created_at,
    updatedAt: resource.updated_at,
  }
}

/**
 * Sanitize a filename for safe Storage object paths.
 */
function safeFilename(originalName: string): string {
  const lastDot = originalName.lastIndexOf(".")
  const base = lastDot > 0 ? originalName.slice(0, lastDot) : originalName
  const ext = lastDot > 0 ? originalName.slice(lastDot) : ""
  const safeBase = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100)
  return `${safeBase || "file"}${ext.toLowerCase()}`
}

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const params = request.nextUrl.searchParams
  const category = params.get("category")
  const level = params.get("level")
  const resourceType = params.get("resourceType")
  const stage = params.get("stage")
  const competitionType = params.get("competitionType")
  const search = params.get("search")?.trim()
  const yearValue = params.get("year")
  const isMixedYear = yearValue === PAST_PAPER_MIXED_YEAR
  let year: number | undefined
  if (yearValue && !isMixedYear) {
    if (!/^\d{4}$/.test(yearValue)) {
      return NextResponse.json({ error: "İl düzgün göstərilməyib." }, { status: 400 })
    }
    year = Number(yearValue)
  }
  if (competitionType && !PAST_PAPER_TYPE_SET.has(competitionType)) {
    return NextResponse.json({ error: "Olimpiada növü düzgün göstərilməyib." }, { status: 400 })
  }
  if (
    resourceType === "PAST_PAPER" &&
    stage &&
    !PAST_PAPER_STAGE_SET.has(stage)
  ) {
    return NextResponse.json({ error: "Mərhələ düzgün göstərilməyib." }, { status: 400 })
  }

  const limit = Math.min(Math.max(Number(params.get("limit") ?? "50"), 1), 100)
  const offset = Math.max(Number(params.get("offset") ?? "0"), 0)

  const supabase = createClient(await cookies())
  let query = supabase
    .from("resources")
    .select(
      "id, title, description, file_url, thumbnail_url, category, topic, level, resource_type, year, is_mixed_year, stage, competition_type, tags, is_published, created_at",
      { count: "exact" },
    )
  if (!isAdmin) query = query.eq("is_published", true)
  if (category) {
    const escapedCategory = category.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
    const escapedTopicTag = `${RESOURCE_CATEGORY_TAG_PREFIX}${escapedCategory}`
    query = query.or(
      `category.eq."${escapedCategory}",tags.cs.{"${escapedTopicTag}"}`,
    )
  }
  if (level === "JUNIOR" || level === "SENIOR") {
    query = query.in("level", [level, "BOTH"])
  } else if (level) {
    query = query.eq("level", level)
  }
  if (resourceType === "PAST_PAPER") {
    query = query.eq("resource_type", "PAST_PAPER")
  } else if (resourceType) {
    query = query.eq("resource_type", resourceType)
  } else {
    // Resources (Kitabxana) must not surface Past Papers (Keçmiş Məsələlər).
    // Past papers live in their own archive (/past-papers) and are filtered
    // there by resourceType=PAST_PAPER. Exclude them here so they don't leak
    // into the general library merely because they are PDFs.
    query = query.neq("resource_type", "PAST_PAPER")
  }
  if (isMixedYear) query = query.eq("is_mixed_year", true)
  else if (year !== undefined) {
    query = query.eq("year", year).eq("is_mixed_year", false)
  }
  if (stage) query = query.eq("stage", stage)
  if (competitionType) query = query.eq("competition_type", competitionType)
  if (search) {
    const safeSearch = search.replace(/[%,()]/g, " ").slice(0, 100)
    query = query.or(
      `title.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,topic.ilike.%${safeSearch}%`,
    )
  }

  const { data: resources, error, count } = await query
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1)
  if (error) {
    console.error("Error fetching resources:", error)
    if (error.code === "PGRST205") {
      return NextResponse.json(
        {
          error:
            "Supabase-da resurs cədvəli API-də tapılmadı. Mövcud sxemi və migration tarixçəsini yoxlayın, sonra uyğun migration-ları tətbiq edin və Data API exposure ayarlarını yoxlayın.",
          code: error.code,
        },
        { status: 503 },
      )
    }
    return NextResponse.json(
      { error: "Resursları yükləmək olmadı." },
      { status: 500 },
    )
  }

  const result = (resources ?? []).map((resource) => {
    const mapped = toResource(resource)
    if (isAdmin) return mapped
    const publicResource = { ...mapped }
    delete publicResource.fileUrl
    delete publicResource.thumbnailUrl
    delete publicResource.isActive
    delete publicResource.createdAt
    return publicResource
  })
  return NextResponse.json({
    data: result,
    count: count ?? 0,
    hasMore: offset + limit < (count ?? 0),
  })
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }

  const title = typeof formData.get("title") === "string"
    ? (formData.get("title") as string).trim()
    : ""
  const description = typeof formData.get("description") === "string"
    ? (formData.get("description") as string).trim() || null
    : null
  const submittedCategory = typeof formData.get("category") === "string"
    ? (formData.get("category") as string).trim()
    : ""
  const categories = normalizeResourceCategories(
    formData.getAll("categories"),
    submittedCategory,
  )
  const category = categories[0] || ""
  const level = typeof formData.get("level") === "string"
    ? (formData.get("level") as string)
    : ""
  const resourceType = typeof formData.get("resourceType") === "string"
    ? (formData.get("resourceType") as string)
    : ""
  const topic = typeof formData.get("topic") === "string"
    ? (formData.get("topic") as string).trim() || null
    : null
  const yearRaw = formData.get("year")
  const isMixedYearRaw = formData.get("isMixedYear")
  if (
    isMixedYearRaw !== null &&
    isMixedYearRaw !== "true" &&
    isMixedYearRaw !== "false"
  ) {
    return NextResponse.json({ error: "İl seçimi düzgün göstərilməyib." }, { status: 400 })
  }
  const isMixedYear = isMixedYearRaw === "true"
  const parsedYear =
    typeof yearRaw === "string" && /^\d{4}$/.test(yearRaw.trim())
      ? Number(yearRaw.trim())
      : null
  const year = isMixedYear ? null : parsedYear
  const stage = typeof formData.get("stage") === "string"
    ? (formData.get("stage") as string).trim() || null
    : null
  const competitionType = typeof formData.get("competitionType") === "string"
    ? (formData.get("competitionType") as string).trim() || null
    : null
  const tagsRaw = formData.get("tags")
  const submittedTags = typeof tagsRaw === "string"
    ? tagsRaw.split(",").map((tag) => tag.trim()).filter(Boolean)
    : []
  const tags = buildResourceTags(submittedTags, categories)
  const isPublished = formData.get("isPublished") !== "false"

  if (!title || !level || !levels.has(level) || !resourceTypes.has(resourceType)) {
    return NextResponse.json(
      { error: "Başlıq, səviyyə və resurs növü tələb olunur." },
      { status: 400 },
    )
  }

  if (isMixedYear && resourceType !== "PAST_PAPER") {
    return NextResponse.json({ error: "Qarışıq il yalnız keçmiş məsələlər üçün seçilə bilər." }, { status: 400 })
  }

  if (resourceType === "PAST_PAPER" && (!competitionType || !PAST_PAPER_TYPE_SET.has(competitionType))) {
    return NextResponse.json({ error: "Olimpiada növü seçilməlidir." }, { status: 400 })
  }
  if (
    resourceType === "PAST_PAPER" &&
    stage &&
    !PAST_PAPER_STAGE_SET.has(stage)
  ) {
    return NextResponse.json({ error: "Mərhələ düzgün göstərilməyib." }, { status: 400 })
  }

  if (yearRaw != null && yearRaw !== "" && year === null) {
    return NextResponse.json({ error: "İl tam ədəd olmalıdır." }, { status: 400 })
  }

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "PDF faylı seçilməyib." }, { status: 400 })
  }

  if (!["application/pdf"].includes(file.type)) {
    return NextResponse.json(
      { error: "Yalnız PDF faylları yükləyə bilərsiniz." },
      { status: 400 },
    )
  }

  const maxFileSize = 50 * 1024 * 1024
  if (file.size === 0) {
    return NextResponse.json({ error: "Boş fayl yükləyə bilməzsiniz." }, { status: 400 })
  }
  if (file.size > maxFileSize) {
    return NextResponse.json(
      { error: `Fayl ölçüsü ${Math.floor(maxFileSize / (1024 * 1024))} MB həddini aşır.` },
      { status: 413 },
    )
  }

  const supabase = createClient(await cookies())

  // Step 1: Insert resource record without Storage path yet.
  const { data: resource, error: insertError } = await supabase
    .from("resources")
    .insert({
      title,
      description,
      file_url: null,
      thumbnail_url: null,
      category,
      topic,
      level,
      resource_type: resourceType,
      year,
      is_mixed_year: isMixedYear,
      stage,
      competition_type: resourceType === "PAST_PAPER" ? competitionType : null,
      tags,
      author_id: session.user.id,
      is_published: isPublished,
    })
    .select(
      "id, title, description, file_url, thumbnail_url, category, topic, level, resource_type, year, is_mixed_year, stage, competition_type, tags, is_published, created_at",
    )
    .single()

  if (insertError) {
    console.error("Error creating resource:", insertError)
    return NextResponse.json(
      { error: "Resurs yaradılmadı." },
      { status: 500 },
    )
  }

  // Step 2: Upload the PDF to Supabase Storage.
  const safeName = safeFilename(file.name)
  const storagePath = `${STORAGE_PREFIX}/${resource.id}/${safeName}`
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    })

  if (uploadError) {
    // Compensating cleanup: delete the resource record since Storage upload failed.
    await supabase.from("resources").delete().eq("id", resource.id)
    console.error("Supabase Storage upload failed:", uploadError)
    return NextResponse.json(
      { error: "Faylı Supabase Storage-a yükləmək olmadı." },
      { status: 500 },
    )
  }

  // Step 3: Update the resource record with Storage metadata.
  // First try full update including file_size, mime_type, original_filename.
  // If those columns don't exist in Supabase (migration not applied), fall back to file_url only.
  let updatedResource
  let updateError
  ;({ data: updatedResource, error: updateError } = await supabase
    .from("resources")
    .update({
      file_url: uploadData.path,
      file_size: file.size,
      mime_type: file.type,
      original_filename: file.name,
    })
    .eq("id", resource.id)
    .select(
      "id, title, description, file_url, thumbnail_url, category, topic, level, resource_type, year, stage, competition_type, tags, file_size, mime_type, original_filename, is_published, created_at, updated_at",
    )
    .single())

  if (updateError) {
    // Fall back to updating just file_url if metadata columns don't exist.
    console.warn("Full metadata update failed, falling back to file_url only:", updateError.message)
    ;({ data: updatedResource, error: updateError } = await supabase
      .from("resources")
      .update({
        file_url: uploadData.path,
      })
      .eq("id", resource.id)
      .select(
        "id, title, description, file_url, thumbnail_url, category, topic, level, resource_type, year, stage, competition_type, tags, is_published, created_at, updated_at",
      )
      .single())
  }

  if (updateError) {
    console.error("Resource metadata update failed:", updateError)
    return NextResponse.json(
      {
        error: "Fayl yükləndi amma metadata saxlanılmadı. ID: " + resource.id,
        resourceId: resource.id,
        storagePath: uploadData.path,
      },
      { status: 500 },
    )
  }

  if (!updatedResource) {
    return NextResponse.json({ error: "Resource not found after update" }, { status: 500 })
  }

  return NextResponse.json(toResource(updatedResource), { status: 201 })
}
