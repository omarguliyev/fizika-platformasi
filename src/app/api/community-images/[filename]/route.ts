import { readFile } from "fs/promises"
import path from "path"
import { NextResponse } from "next/server"
import { getCommunityUploadDirectory } from "@/lib/uploads"

const storageBucket = "question-images"
const isVercel = process.env.VERCEL === "1"
const contentTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params
  if (!/^[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(filename)) {
    return NextResponse.json({ error: "Şəkil tapılmadı." }, { status: 404 })
  }

  if (isVercel) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (!supabaseUrl) {
      console.error("Community image storage is unavailable: Supabase URL is not configured.")
      return NextResponse.json({ error: "Şəkil xidməti hazır deyil." }, { status: 503 })
    }

    let storageUrl: URL
    try {
      storageUrl = new URL(
        `/storage/v1/object/public/${storageBucket}/community/${filename}`,
        supabaseUrl,
      )
    } catch (error) {
      console.error("Community image storage URL is invalid:", error)
      return NextResponse.json({ error: "Şəkil xidməti hazır deyil." }, { status: 503 })
    }

    return NextResponse.redirect(storageUrl, {
      status: 307,
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    })
  }

  try {
    const image = await readFile(path.join(getCommunityUploadDirectory(), filename))
    return new NextResponse(image, {
      headers: {
        "Content-Type": contentTypes[path.extname(filename)],
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json({ error: "Şəkil tapılmadı." }, { status: 404 })
    }
    console.error("Community image could not be read:", error)
    return NextResponse.json({ error: "Şəkli oxumaq mümkün olmadı." }, { status: 500 })
  }
}
