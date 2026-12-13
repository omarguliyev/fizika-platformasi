import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import {
  buildResourceTags,
  getResourceCategories,
  normalizeResourceCategories,
  RESOURCE_CATEGORY_TAG_PREFIX,
} from "@/lib/resource-categories"
import {
  isResourceStoragePathForId,
  MAX_RESOURCE_FILE_SIZE,
  RESOURCE_BUCKET,
  RESOURCE_STORAGE_PREFIX,
  safeResourceFilename,
} from "@/lib/resource-upload"
import { createClient } from "@/utils/supabase/server"
import {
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

type RouteContext = { params: Promise<{ id: string }> }

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const id = (await params).id
  const supabase = createClient(await cookies())

  // Fetch existing resource for old file path
  const { data: existingResource, error: fetchError } = await supabase
    .from("resources")
    .select("file_url, file_size, mime_type, original_filename, category, tags, is_published, competition_type, is_mixed_year")
    .eq("id", id)
    .maybeSingle()

  if (fetchError) {
    console.error("Error fetching resource:", fetchError)
    return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 500 })
  }
  if (!existingResource) {
    return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 404 })
  }

  const contentType = request.headers.get("content-type") || ""
  let file: File | null = null
  let data: Record<string, unknown>

  const isMultipart = contentType.includes("multipart/form-data")

  if (isMultipart) {
    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
    }
    file = formData.get("file") instanceof File ? (formData.get("file") as File) : null
    const submittedCategories = formData.getAll("categories")
    const formYear = formData.get("year")
    const parsedFormYear =
      typeof formYear === "string" && /^\d{4}$/.test(formYear.trim())
        ? Number(formYear.trim())
        : typeof formYear === "string" && formYear.trim()
          ? formYear.trim()
          : null
    const formMixedYear = formData.get("isMixedYear")
    data = {
      title: typeof formData.get("title") === "string"
        ? (formData.get("title") as string).trim()
        : "",
      description: typeof formData.get("description") === "string"
        ? (formData.get("description") as string).trim() || null
        : null,
      category: typeof formData.get("category") === "string"
        ? (formData.get("category") as string).trim()
        : "",
      categories: submittedCategories.length ? submittedCategories : undefined,
      level: typeof formData.get("level") === "string"
        ? (formData.get("level") as string)
        : "",
      resourceType: typeof formData.get("resourceType") === "string"
        ? (formData.get("resourceType") as string)
        : "",
      topic: typeof formData.get("topic") === "string"
        ? (formData.get("topic") as string).trim() || null
        : null,
      year: parsedFormYear,
      isMixedYear: formMixedYear === null
        ? undefined
        : formMixedYear === "true"
          ? true
          : formMixedYear === "false"
            ? false
            : null,
      stage: typeof formData.get("stage") === "string"
        ? (formData.get("stage") as string).trim() || null
        : null,
      competitionType: typeof formData.get("competitionType") === "string"
        ? (formData.get("competitionType") as string).trim() || null
        : null,
      tags: typeof formData.get("tags") === "string"
        ? (formData.get("tags") as string).split(",").map((t) => t.trim()).filter(Boolean)
        : [],
      isPublished: formData.get("isPublished") !== "false",
      isActive: typeof formData.get("isActive") === "string"
        ? formData.get("isActive") === "true"
        : undefined,
    }
  } else {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
    }
    if (typeof body !== "object" || body === null) {
      return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
    }
    data = body as Record<string, unknown>
  }

  const title = typeof data.title === "string" ? data.title.trim() : ""
  const description = typeof data.description === "string"
    ? data.description.trim() || null
    : null
  const submittedCategory = typeof data.category === "string" ? data.category.trim() : ""
  const level = typeof data.level === "string" ? data.level : ""
  const resourceType = typeof data.resourceType === "string" ? data.resourceType : ""
  const topic = typeof data.topic === "string" ? data.topic.trim() || null : null
  const stage = typeof data.stage === "string" ? data.stage.trim() || null : null
  const submittedCompetitionType =
    typeof data.competitionType === "string" ? data.competitionType.trim() || null : null
  const submittedTags = Array.isArray(data.tags)
    ? data.tags.filter((tag): tag is string => typeof tag === "string")
    : typeof data.tags === "string"
      ? data.tags.split(",").map((tag) => tag.trim()).filter(Boolean)
      : []
  const existing = existingResource as Record<string, unknown>
  if (data.isMixedYear !== undefined && typeof data.isMixedYear !== "boolean") {
    return NextResponse.json({ error: "İl seçimi düzgün göstərilməyib." }, { status: 400 })
  }
  if (data.isMixedYear === true && resourceType !== "PAST_PAPER") {
    return NextResponse.json({ error: "Qarışıq il yalnız keçmiş məsələlər üçün seçilə bilər." }, { status: 400 })
  }
  const isMixedYear =
    resourceType === "PAST_PAPER" &&
    (data.isMixedYear === undefined
      ? existing.is_mixed_year === true
      : data.isMixedYear)
  const yearRaw = data.year
  if (isMixedYear && yearRaw != null && yearRaw !== "") {
    return NextResponse.json({ error: "Qarışıq il seçiləndə konkret il göndərilə bilməz." }, { status: 400 })
  }
  const parsedYear =
    typeof yearRaw === "number"
      ? yearRaw
      : typeof yearRaw === "string" && /^\d{4}$/.test(yearRaw.trim())
        ? Number(yearRaw.trim())
        : null
  const year = isMixedYear ? null : parsedYear
  if (yearRaw != null && yearRaw !== "" && year === null) {
    return NextResponse.json({ error: "İl tam ədəd olmalıdır." }, { status: 400 })
  }
  const isPublished =
    typeof data.isPublished === "boolean"
      ? data.isPublished
      : typeof data.isActive === "boolean"
        ? data.isActive
        : true

  if (!title || !level || !levels.has(level) || !resourceTypes.has(resourceType)) {
    return NextResponse.json(
      { error: "Başlıq, səviyyə və resurs növü tələb olunur." },
      { status: 400 },
    )
  }

  const existingCompetitionType =
    typeof existing.competition_type === "string" ? existing.competition_type : null
  const competitionType = submittedCompetitionType ?? existingCompetitionType
  if (submittedCompetitionType && !PAST_PAPER_TYPE_SET.has(submittedCompetitionType)) {
    return NextResponse.json({ error: "Olimpiada növü düzgün göstərilməyib." }, { status: 400 })
  }
  if (
    resourceType === "PAST_PAPER" &&
    (!competitionType || !PAST_PAPER_TYPE_SET.has(competitionType))
  ) {
    return NextResponse.json({ error: "Olimpiada növü seçilməlidir." }, { status: 400 })
  }
  if (
    resourceType === "PAST_PAPER" &&
    stage &&
    !PAST_PAPER_STAGE_SET.has(stage)
  ) {
    return NextResponse.json({ error: "Mərhələ düzgün göstərilməyib." }, { status: 400 })
  }
  const existingCategories = getResourceCategories(existing.category, existing.tags)
  const categories =
    data.categories === undefined
      ? normalizeResourceCategories(
          [submittedCategory, ...existingCategories.slice(1)],
        )
      : normalizeResourceCategories(data.categories, submittedCategory)
  const category = categories[0] || ""
  const tags = buildResourceTags(submittedTags, categories)
  let newFileUrl = existing.file_url as string | null
  let newFileSize = existing.file_size as number | null
  let newMimeType = existing.mime_type as string | null
  let newOriginalFilename = existing.original_filename as string | null
  const oldFileUrl = existing.file_url as string | null
  let signedFilePath: string | null = null

  if (typeof data.fileUrl === "string") {
    if (!isResourceStoragePathForId(data.fileUrl, id)) {
      return NextResponse.json({ error: "Fayl yolu düzgün deyil." }, { status: 400 })
    }

    const fileSize = data.fileSize
    const mimeType = data.mimeType
    const originalFilename = data.originalFilename
    if (
      typeof fileSize !== "number" ||
      !Number.isInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_RESOURCE_FILE_SIZE ||
      mimeType !== "application/pdf" ||
      typeof originalFilename !== "string" ||
      !originalFilename.trim()
    ) {
      return NextResponse.json({ error: "PDF fayl məlumatları düzgün deyil." }, { status: 400 })
    }

    signedFilePath = data.fileUrl
    newFileUrl = signedFilePath
    newFileSize = fileSize
    newMimeType = mimeType
    newOriginalFilename = originalFilename.trim().slice(0, 255)
  }

  if (file) {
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

    // Upload new file before updating DB so the old file is not lost if upload fails.
    const safeName = safeResourceFilename(file.name)
    const storagePath = `${RESOURCE_STORAGE_PREFIX}/${id}/${safeName}`
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from(RESOURCE_BUCKET)
      .upload(storagePath, file, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      console.error("Supabase Storage upload failed:", uploadError)
      return NextResponse.json(
        { error: "Faylı Supabase Storage-a yükləmək olmadı." },
        { status: 500 },
      )
    }

    newFileUrl = uploadData.path
    newFileSize = file.size
    newMimeType = file.type
    newOriginalFilename = file.name
  }

  const { data: resource, error } = await supabase
    .from("resources")
    .update({
      title,
      description,
      file_url: newFileUrl,
      file_size: newFileSize,
      mime_type: newMimeType,
      original_filename: newOriginalFilename,
      category,
      topic,
      level,
      resource_type: resourceType,
      year,
      is_mixed_year: isMixedYear,
      stage,
      competition_type: resourceType === "PAST_PAPER" ? competitionType : null,
      tags,
      is_published: isPublished,
    })
    .eq("id", id)
    .select(
      "id, title, description, file_url, thumbnail_url, category, topic, level, resource_type, year, is_mixed_year, stage, competition_type, tags, file_size, mime_type, original_filename, is_published, created_at, updated_at",
    )
    .maybeSingle()

  if (error) {
    console.error("Error updating resource:", error)
    // If DB update failed after successful upload, clean up the new Storage object.
    const isUnfinalizedDraft =
      existing.file_size == null &&
      existing.mime_type == null &&
      existing.is_published === false
    if (
      newFileUrl &&
      ((file && newFileUrl !== oldFileUrl) ||
        (signedFilePath && (signedFilePath !== oldFileUrl || isUnfinalizedDraft)))
    ) {
      await supabase.storage.from(RESOURCE_BUCKET).remove([newFileUrl])
    }
    return NextResponse.json(
      { error: "Resursu yeniləmək olmadı." },
      { status: 500 },
    )
  }
  if (!resource) {
    return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 404 })
  }

  // Delete old Storage object after a successful replacement.
  if ((file || signedFilePath) && oldFileUrl && oldFileUrl !== newFileUrl) {
    await supabase.storage.from(RESOURCE_BUCKET).remove([oldFileUrl])
  }

  return NextResponse.json({
    id: resource.id,
    title: resource.title,
    description: resource.description,
    fileUrl: resource.file_url,
    thumbnailUrl: resource.thumbnail_url,
    category: resource.category,
    categories: getResourceCategories(resource.category, resource.tags),
    topic: resource.topic,
    level: resource.level,
    resourceType: resource.resource_type,
    year: resource.year,
    isMixedYear: resource.is_mixed_year === true,
    stage: resource.stage,
    competitionType: resource.competition_type,
    tags: Array.isArray(resource.tags)
      ? resource.tags.filter(
          (tag): tag is string =>
            typeof tag === "string" && !tag.startsWith(RESOURCE_CATEGORY_TAG_PREFIX),
        )
      : [],
    fileSize: resource.file_size,
    mimeType: resource.mime_type,
    originalFilename: resource.original_filename,
    isActive: resource.is_published,
    createdAt: resource.created_at,
    updatedAt: resource.updated_at,
  })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const id = (await params).id
  const supabase = createClient(await cookies())

  // Fetch the resource first so we can clean up its Storage object.
  const { data: existingResource, error: fetchError } = await supabase
    .from("resources")
    .select("file_url")
    .eq("id", id)
    .maybeSingle()

  if (fetchError) {
    console.error("Error fetching resource:", fetchError)
    return NextResponse.json({ error: "Resursu silmək olmadı." }, { status: 500 })
  }
  if (!existingResource) {
    return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 404 })
  }

  const { error, count } = await supabase
    .from("resources")
    .delete({ count: "exact" })
    .eq("id", id)
  if (error) {
    console.error("Error deleting resource:", error)
    return NextResponse.json(
      { error: "Resursu silmək olmadı." },
      { status: 500 },
    )
  }
  if (!count) {
    return NextResponse.json({ error: "Resurs tapılmadı." }, { status: 404 })
  }

  // Clean up the Storage object if one exists.
  const fileUrl = (existingResource as Record<string, unknown>).file_url as
    | string
    | null
  if (fileUrl) {
    await supabase.storage.from(RESOURCE_BUCKET).remove([fileUrl])
  }

  return NextResponse.json({ success: true })
}
