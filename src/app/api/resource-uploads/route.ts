import { cookies } from "next/headers"
import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  buildResourceTags,
  normalizeResourceCategories,
} from "@/lib/resource-categories"
import {
  MAX_RESOURCE_FILE_SIZE,
  RESOURCE_BUCKET,
  RESOURCE_STORAGE_PREFIX,
  isResourceStoragePathForId,
  safeResourceFilename,
} from "@/lib/resource-upload"
import {
  PAST_PAPER_STAGE_SET,
  PAST_PAPER_TYPE_SET,
} from "@/lib/past-papers"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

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

type UploadRequest = {
  resourceId?: string
  fileName?: string
  fileSize?: number
  contentType?: string
  title?: string
  description?: string
  categories?: unknown
  category?: string
  level?: string
  resourceType?: string
  year?: string
  isMixedYear?: boolean
  stage?: string
  competitionType?: string
  isPublished?: boolean
  tags?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  let body: UploadRequest
  try {
    const parsed: unknown = await request.json()
    if (!isRecord(parsed)) {
      return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
    }
    body = parsed as UploadRequest
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }

  const fileName = typeof body.fileName === "string" ? body.fileName.trim() : ""
  const fileSize = body.fileSize
  const isTooLarge = typeof fileSize === "number" && fileSize > MAX_RESOURCE_FILE_SIZE
  if (!fileName) {
    return NextResponse.json({ error: "Fayl adı tələb olunur." }, { status: 400 })
  }
  if (body.contentType !== "application/pdf") {
    return NextResponse.json({ error: "Yalnız PDF faylları yükləyə bilərsiniz." }, { status: 400 })
  }
  if (
    typeof fileSize !== "number" ||
    !Number.isInteger(fileSize) ||
    fileSize <= 0 ||
    isTooLarge
  ) {
    return NextResponse.json(
      { error: "PDF faylı boş və ya 50 MB ölçü həddindən böyükdür." },
      { status: isTooLarge ? 413 : 400 },
    )
  }

  const supabase = createClient(await cookies())
  const isNewResource = body.resourceId === undefined
  let resourceId: string
  let storagePath: string
  if (isNewResource) {
    const title = typeof body.title === "string" ? body.title.trim() : ""
    const level = typeof body.level === "string" ? body.level : ""
    const resourceType = typeof body.resourceType === "string" ? body.resourceType : ""
    if (body.isMixedYear !== undefined && typeof body.isMixedYear !== "boolean") {
      return NextResponse.json({ error: "İl seçimi düzgün göstərilməyib." }, { status: 400 })
    }
    const isMixedYear = body.isMixedYear === true
    const yearRaw = typeof body.year === "string" ? body.year.trim() : ""
    const year =
      isMixedYear
        ? null
        : /^\d{4}$/.test(yearRaw)
          ? Number(yearRaw)
          : null
    if (!title || !levels.has(level) || !resourceTypes.has(resourceType)) {
      return NextResponse.json(
        { error: "Başlıq, səviyyə və resurs növü tələb olunur." },
        { status: 400 },
      )
    }
    if (yearRaw && (year === null || isMixedYear)) {
      return NextResponse.json({ error: "İl tam ədəd olmalıdır." }, { status: 400 })
    }
    if (isMixedYear && resourceType !== "PAST_PAPER") {
      return NextResponse.json({ error: "Qarışıq il yalnız keçmiş məsələlər üçün seçilə bilər." }, { status: 400 })
    }
    const stage = typeof body.stage === "string" ? body.stage.trim() || null : null
    const competitionType =
      typeof body.competitionType === "string" ? body.competitionType.trim() : ""
    if (
      resourceType === "PAST_PAPER" &&
      (!competitionType || !PAST_PAPER_TYPE_SET.has(competitionType))
    ) {
      return NextResponse.json({ error: "Olimpiada növü seçilməlidir." }, { status: 400 })
    }
    if (stage && !PAST_PAPER_STAGE_SET.has(stage)) {
      return NextResponse.json({ error: "Mərhələ düzgün göstərilməyib." }, { status: 400 })
    }

    resourceId = randomUUID()
    storagePath = `${RESOURCE_STORAGE_PREFIX}/${resourceId}/${randomUUID()}-${safeResourceFilename(fileName)}`
    const categories = normalizeResourceCategories(body.categories, body.category)
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((tag): tag is string => typeof tag === "string")
      : typeof body.tags === "string"
        ? body.tags.split(",").map((tag) => tag.trim()).filter(Boolean)
        : []
    const { error } = await supabase.from("resources").insert({
      id: resourceId,
      title,
      description: typeof body.description === "string" ? body.description.trim() || null : null,
      file_url: storagePath,
      thumbnail_url: null,
      category: categories[0] || "",
      topic: null,
      level,
      resource_type: resourceType,
      year,
      is_mixed_year: isMixedYear,
      stage,
      competition_type: resourceType === "PAST_PAPER" ? competitionType : null,
      tags: buildResourceTags(tags, categories),
      author_id: session.user.id,
      is_published: false,
    })
    if (error) {
      console.error("Error creating resource upload draft:", error)
      return NextResponse.json({ error: "Resurs yaradılmadı." }, { status: 500 })
    }
  } else {
    if (
      typeof body.resourceId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        body.resourceId,
      )
    ) {
      return NextResponse.json({ error: "Resurs ID-si düzgün deyil." }, { status: 400 })
    }
    resourceId = body.resourceId
    const { data: existingResource, error } = await supabase
      .from("resources")
      .select("id")
      .eq("id", resourceId)
      .maybeSingle()
    if (error) {
      console.error("Error checking resource before upload:", error)
      return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 500 })
    }
    if (!existingResource) {
      return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 404 })
    }
    storagePath = `${RESOURCE_STORAGE_PREFIX}/${resourceId}/${randomUUID()}-${safeResourceFilename(fileName)}`
  }

  let uploadToken: string
  try {
    const { data, error } = await createServiceClient()
      .storage.from(RESOURCE_BUCKET)
      .createSignedUploadUrl(storagePath)
    if (error) {
      console.error("Supabase signed resource upload failed:", error)
      if (isNewResource) {
        const { error: cleanupError } = await supabase
          .from("resources")
          .delete()
          .eq("id", resourceId)
        if (cleanupError) console.error("Unable to remove resource upload draft:", cleanupError)
      }
      return NextResponse.json(
        { error: "Fayl yükləmə bağlantısını yaratmaq olmadı." },
        { status: 500 },
      )
    }
    uploadToken = data.token
  } catch (error) {
    console.error("Unable to create signed resource upload URL:", error)
    if (isNewResource) {
      const { error: cleanupError } = await supabase
        .from("resources")
        .delete()
        .eq("id", resourceId)
      if (cleanupError) console.error("Unable to remove resource upload draft:", cleanupError)
    }
    return NextResponse.json(
      { error: "Fayl yükləmə bağlantısını yaratmaq olmadı." },
      { status: 503 },
    )
  }

  return NextResponse.json({
    resourceId,
    storagePath,
    token: uploadToken,
  })
}

export async function DELETE(request: NextRequest) {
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
  if (
    !isRecord(body) ||
    typeof body.resourceId !== "string" ||
    typeof body.storagePath !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      body.resourceId,
    ) ||
    !isResourceStoragePathForId(body.storagePath, body.resourceId)
  ) {
    return NextResponse.json({ error: "Fayl yolu düzgün deyil." }, { status: 400 })
  }

  try {
    const { error } = await createServiceClient()
      .storage.from(RESOURCE_BUCKET)
      .remove([body.storagePath])
    if (error) {
      console.error("Unable to clean up failed resource upload:", error)
      return NextResponse.json({ error: "Yüklənmiş faylı təmizləmək olmadı." }, { status: 500 })
    }
  } catch (error) {
    console.error("Resource upload cleanup is unavailable:", error)
    return NextResponse.json({ error: "Yüklənmiş faylı təmizləmək olmadı." }, { status: 503 })
  }
  return NextResponse.json({ success: true })
}
