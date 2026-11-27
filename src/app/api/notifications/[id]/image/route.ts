import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { isNotificationSchemaUnavailable, NOTIFICATION_SCHEMA_ERROR } from "@/lib/notification-errors"
import { isValidMessageId } from "@/lib/messages"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

type RouteContext = { params: Promise<{ id: string }> }
const IMAGE_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i

export async function GET(request: Request, { params }: RouteContext) {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  }

  const { id } = await params
  const path = new URL(request.url).searchParams.get("path")
  if (
    !isValidMessageId(id) ||
    !path ||
    !IMAGE_PATH_PATTERN.test(path) ||
    !path.startsWith(`${id}/`)
  ) {
    return NextResponse.json({ error: "Şəkil tapılmadı." }, { status: 404 })
  }

  try {
    const supabase = createClient(await cookies())
    if (session.user.role !== "admin") {
      const { data: recipient, error } = await supabase
        .from("notification_recipients")
        .select("id")
        .eq("notification_id", id)
        .eq("user_id", session.user.id)
        .maybeSingle()
      if (error) {
        console.error("Failed to authorize message image:", error)
        return NextResponse.json(
          {
            error: isNotificationSchemaUnavailable(error)
              ? NOTIFICATION_SCHEMA_ERROR
              : "Şəkli yükləmək olmadı.",
          },
          { status: isNotificationSchemaUnavailable(error) ? 503 : 500 },
        )
      }
      if (!recipient) return NextResponse.json({ error: "Şəkil tapılmadı." }, { status: 404 })
    }

    const { data: image, error: storageError } = await createServiceClient()
      .storage.from("message-images")
      .download(path)
    if (storageError || !image) {
      console.error("Failed to download message image:", storageError)
      return NextResponse.json({ error: "Şəkli yükləmək olmadı." }, { status: 404 })
    }

    return new Response(image, {
      headers: {
        "Content-Type": image.type || "application/octet-stream",
        "Content-Length": String(image.size),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    })
  } catch (error) {
    console.error("Failed to serve message image:", error)
    return NextResponse.json({ error: "Şəkli yükləmək olmadı." }, { status: 500 })
  }
}
