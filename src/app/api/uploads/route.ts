import { randomUUID } from "crypto"
import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

const MAX_FILE_SIZE = 50 * 1024 * 1024 // 50 MB
const ALLOWED_MIME_TYPES = new Set(["application/pdf"])
const BUCKET = "resources"
const STORAGE_PREFIX = "educational-pdfs"

/**
 * Sanitize a filename for safe Storage object paths.
 * Replaces spaces and unsafe characters, preserves the extension.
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

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: "Fayl düzgün göndərilməyib." }, { status: 400 })
  }

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Fayl seçilməyib." },
      { status: 400 },
    )
  }

  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return NextResponse.json(
      { error: "Yalnız PDF faylları yükləyə bilərsiniz." },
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
      { error: `Fayl ölçüsü ${Math.floor(MAX_FILE_SIZE / (1024 * 1024))} MB həddini aşır.` },
      { status: 413 },
    )
  }

  const resourceId = formData.get("resourceId")
  const folder = typeof resourceId === "string" && resourceId.length > 0
    ? resourceId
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
    console.error("Supabase resource upload failed:", error)
    return NextResponse.json(
      { error: "Faylı Supabase Storage-a yükləmək olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json(
    {
      url: data.path,
      name: file.name,
      type: file.type,
      size: file.size,
      bucket: BUCKET,
      path: data.path,
    },
    { status: 201 },
  )
}
