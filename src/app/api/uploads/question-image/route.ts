import { randomUUID } from "crypto"
import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const BUCKET = "question-images"
const STORAGE_PREFIX = "question-images"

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
  return `${safeBase || "image"}${ext.toLowerCase()}`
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
    return NextResponse.json(
      { error: "Fayl düzgün göndərilməyib." },
      { status: 400 },
    )
  }

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Şəkil seçilməyib." },
      { status: 400 },
    )
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Yalnız JPEG, PNG və WEBP şəkillər yükləyə bilərsiniz." },
      { status: 400 },
    )
  }

  if (file.size === 0) {
    return NextResponse.json(
      { error: "Boş fayl yükləyə bilməzsiniz." },
      { status: 400 },
    )
  }

  if (file.size > MAX_FILE_SIZE) {
    return NextResponse.json(
      { error: `Şəkil ölçüsü ${Math.floor(MAX_FILE_SIZE / (1024 * 1024))} MB həddini aşır.` },
      { status: 413 },
    )
  }

  const questionId = formData.get("questionId")
  const folder =
    typeof questionId === "string" && questionId.length > 0
      ? questionId
      : session.user.id

  const path = `${STORAGE_PREFIX}/${folder}/${randomUUID()}_${safeFilename(file.name)}`
  const supabase = createClient(await cookies())
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    })

  if (error) {
    console.error("Supabase image upload failed:", error)
    return NextResponse.json(
      { error: "Şəkili Supabase Storage-a yükləmək olmadı." },
      { status: 500 },
    )
  }

  // Build the public URL for the uploaded image.
  const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path)

  return NextResponse.json(
    {
      url: urlData.publicUrl,
      path: data.path,
      name: file.name,
      type: file.type,
      size: file.size,
      bucket: BUCKET,
    },
    { status: 201 },
  )
}
