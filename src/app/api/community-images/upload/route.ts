import { randomUUID } from "crypto"
import { mkdir, writeFile } from "fs/promises"
import path from "path"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { getCommunityUploadDirectory } from "@/lib/uploads"
import { createServiceClient } from "@/utils/supabase/service"

const imageExtensions: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
}
const storageBucket = "question-images"
const isVercel = process.env.VERCEL === "1"

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const formData = await request.formData()
  const file = formData.get("file")
  if (!(file instanceof File) || !imageExtensions[file.type]) {
    return NextResponse.json({ error: "JPG, PNG və ya WebP şəkli seçin." }, { status: 400 })
  }
  const maxFileSize = isVercel ? 4 * 1024 * 1024 : 8 * 1024 * 1024
  if (file.size === 0 || file.size > maxFileSize) {
    const maxFileSizeInMb = maxFileSize / (1024 * 1024)
    return NextResponse.json(
      { error: `Şəklin ölçüsü ${maxFileSizeInMb} MB-dan kiçik olmalıdır.` },
      { status: 413 },
    )
  }

  const filename = `${randomUUID()}${imageExtensions[file.type]}`
  if (isVercel) {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        { error: "Şəkil yükləmək üçün serverdə Supabase Storage açarı sazlanmalıdır." },
        { status: 503 },
      )
    }

    const { error } = await createServiceClient()
      .storage.from(storageBucket)
      .upload(`community/${filename}`, file, {
        cacheControl: "31536000",
        contentType: file.type,
        upsert: false,
      })

    if (error) {
      console.error("Community image could not be uploaded to Supabase Storage:", error)
      return NextResponse.json({ error: "Şəkli yükləmək mümkün olmadı." }, { status: 500 })
    }
  } else {
    const uploadDirectory = getCommunityUploadDirectory()
    await mkdir(uploadDirectory, { recursive: true })
    await writeFile(
      path.join(/*turbopackIgnore: true*/ uploadDirectory, filename),
      Buffer.from(await file.arrayBuffer()),
    )
  }

  return NextResponse.json({ url: `/api/community-images/${filename}` }, { status: 201 })
}
