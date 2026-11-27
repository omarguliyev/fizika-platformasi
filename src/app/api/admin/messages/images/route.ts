import { NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { isValidMessageId } from "@/lib/messages"
import { createServiceClient } from "@/utils/supabase/service"

const MAX_IMAGE_SIZE = 5 * 1024 * 1024
const IMAGE_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
}

function hasExpectedSignature(bytes: Uint8Array, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    )
  }
  if (mimeType === "image/gif") {
    const signature = new TextDecoder().decode(bytes.slice(0, 6))
    return signature === "GIF87a" || signature === "GIF89a"
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
    )
  }
  return false
}

async function authorizeAdmin() {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return {
      session: null,
      response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 }),
    }
  }
  if (session.user.role !== "admin") {
    return {
      session: null,
      response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 }),
    }
  }
  return { session, response: null }
}

export async function POST(request: Request) {
  const { response } = await authorizeAdmin()
  if (response) return response
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Şəkil yükləməsi üçün serverdə Supabase service role açarı sazlanmalıdır." },
      { status: 503 },
    )
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: "Yükləmə məlumatları düzgün deyil." }, { status: 400 })
  }

  const messageId = formData.get("messageId")
  const file = formData.get("file")
  if (
    typeof messageId !== "string" ||
    !isValidMessageId(messageId) ||
    !(file instanceof File)
  ) {
    return NextResponse.json({ error: "Mesaj və ya şəkil məlumatları düzgün deyil." }, { status: 400 })
  }
  if (!MIME_EXTENSIONS[file.type] || file.size < 1 || file.size > MAX_IMAGE_SIZE) {
    return NextResponse.json(
      { error: "JPEG, PNG, GIF və ya WebP şəkilləri 5 MB həddində yükləyin." },
      { status: 400 },
    )
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!hasExpectedSignature(bytes, file.type)) {
      return NextResponse.json({ error: "Faylın məzmunu şəkil formatına uyğun deyil." }, { status: 415 })
    }

    const path = `${messageId}/${crypto.randomUUID()}.${MIME_EXTENSIONS[file.type]}`
    const { error } = await createServiceClient()
      .storage.from("message-images")
      .upload(path, new Blob([bytes], { type: file.type }), {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      })

    if (error) {
      console.error("Failed to upload message image:", error)
      return NextResponse.json({ error: "Şəkli Supabase Storage-a yükləmək olmadı." }, { status: 500 })
    }

    return NextResponse.json({ path })
  } catch (error) {
    console.error("Failed to upload message image:", error)
    return NextResponse.json({ error: "Şəkli yükləmək olmadı." }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const { response } = await authorizeAdmin()
  if (response) return response
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Şəkil silinməsi üçün serverdə Supabase service role açarı sazlanmalıdır." },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("messageId" in body) ||
    typeof body.messageId !== "string" ||
    !isValidMessageId(body.messageId) ||
    !("path" in body) ||
    typeof body.path !== "string" ||
    !body.path.startsWith(`${body.messageId}/`) ||
    !IMAGE_PATH_PATTERN.test(body.path)
  ) {
    return NextResponse.json({ error: "Şəkil ünvanı düzgün deyil." }, { status: 400 })
  }

  try {
    const { error } = await createServiceClient()
      .storage.from("message-images")
      .remove([body.path])

    if (error) {
      console.error("Failed to delete message image:", error)
      return NextResponse.json({ error: "Şəkli Storage-dan silmək olmadı." }, { status: 500 })
    }
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Failed to delete message image:", error)
    return NextResponse.json({ error: "Şəkli silmək olmadı." }, { status: 500 })
  }
}
