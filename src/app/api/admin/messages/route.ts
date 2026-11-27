import { NextResponse } from "next/server"
import { createServiceClient } from "@/utils/supabase/service"
import { getAuthSession } from "@/lib/auth"
import {
  isNotificationSchemaUnavailable,
  NOTIFICATION_SCHEMA_ERROR,
} from "@/lib/notification-errors"
import {
  isValidMessageId,
  messageImagePaths,
  messagePreview,
  validateMessageDocument,
} from "@/lib/messages"

const BATCH_SIZE = 500
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function authorizeAdmin() {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return { session: null, response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 }) }
  }
  if (session.user.role !== "admin") {
    return { session: null, response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 }) }
  }
  return { session, response: null }
}

export async function DELETE(request: Request) {
  const { response } = await authorizeAdmin()
  if (response) return response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !UUID_PATTERN.test(body.id)
  ) {
    return NextResponse.json({ error: "Mesaj məlumatları düzgün deyil." }, { status: 400 })
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Mesajı silmək üçün serverdə Supabase service role açarı sazlanmalıdır." },
      { status: 503 },
    )
  }

  try {
    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", body.id)
      .select("id")

    if (error) {
      console.error("Failed to delete admin message:", error)
      return NextResponse.json({ error: "Mesajı silmək olmadı." }, { status: 500 })
    }
    if (!data?.length) {
      return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })
    }

    let warning: string | undefined
    const { data: images, error: listError } = await supabase
      .storage.from("message-images")
      .list(body.id, { limit: 100 })
    if (listError) {
      console.error("Failed to list deleted message images:", listError)
      warning = "Mesaj silindi, lakin onun şəkillərini təmizləmək olmadı."
    } else if (images.length > 0) {
      const { error: removeError } = await supabase
        .storage.from("message-images")
        .remove(images.map((image) => `${body.id}/${image.name}`))
      if (removeError) {
        console.error("Failed to remove deleted message images:", removeError)
        warning = "Mesaj silindi, lakin onun şəkillərini təmizləmək olmadı."
      }
    }

    return NextResponse.json({ success: true, ...(warning ? { warning } : {}) })
  } catch (error) {
    console.error("Failed to delete admin message:", error)
    return NextResponse.json({ error: "Mesajı silmək olmadı." }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { session, response } = await authorizeAdmin()
  if (response) return response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    !("type" in body) ||
    !("title" in body) ||
    !("body" in body)
  ) {
    return NextResponse.json({ error: "Məsaj məlumatları düzgün deyil." }, { status: 400 })
  }

  const input = body as Record<string, unknown>
  const type = input.type
  const title = typeof input.title === "string" ? input.title.trim() : ""

  if (type !== "individual" && type !== "announcement") {
    return NextResponse.json({ error: "Məsaj növü düzgün deyil." }, { status: 400 })
  }
  if (title.length < 1 || title.length > 200) {
    return NextResponse.json({ error: "Başlıq 1–200 simvol arasında olmalıdır." }, { status: 400 })
  }
  const notificationId =
    typeof input.notificationId === "string"
      ? input.notificationId.trim()
      : crypto.randomUUID()
  if (!isValidMessageId(notificationId)) {
    return NextResponse.json({ error: "Mesaj identifikatoru düzgün deyil." }, { status: 400 })
  }

  const { document, error: contentError } = validateMessageDocument(
    input.body,
    notificationId,
  )
  if (!document || contentError) {
    return NextResponse.json(
      { error: contentError ?? "Mesajın formatı düzgün deyil." },
      { status: 400 },
    )
  }
  const messageBody = JSON.stringify(document)
  const preview = messagePreview(messageBody, notificationId)

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Mesaj göndərilməsi üçün serverdə Supabase service role açarı sazlanmalıdır." },
      { status: 503 },
    )
  }

  try {
    const supabase = createServiceClient()

    let recipientIds: string[] = []

    if (type === "individual") {
      const recipientId =
        typeof input.recipientId === "string"
          ? input.recipientId.trim()
          : ""

      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      if (!uuidPattern.test(recipientId)) {
        return NextResponse.json(
          { error: "Alıcı ID düzgün deyil." },
          { status: 400 }
        )
      }

      // Validate the recipient exists and is not an admin.
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id, role")
        .eq("id", recipientId)
        .maybeSingle()

      if (profileError) {
        console.error("Failed to validate message recipient:", profileError)
        return NextResponse.json(
          { error: "Alıcı hesabını təsdiqləmək olmadı." },
          { status: 500 },
        )
      }
      if (!profile) {
        return NextResponse.json({ error: "Alıcı tapılmadı." }, { status: 404 })
      }
      if (profile.role === "admin") {
        return NextResponse.json(
          { error: "Administrator hesabına fərdi mesaj göndərilə bilməz." },
          { status: 403 }
        )
      }

      recipientIds = [recipientId]
    } else {
      for (let offset = 0; ; offset += BATCH_SIZE) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, role")
          .neq("role", "admin")
          .order("id", { ascending: true })
          .range(offset, offset + BATCH_SIZE - 1)

        if (profilesError) {
          console.error("Failed to fetch announcement recipients:", profilesError)
          return NextResponse.json(
            { error: "Alıcı siyahısı hazırlanmadı." },
            { status: 500 }
          )
        }

        recipientIds.push(...(profiles ?? []).map((profile) => profile.id))
        if (!profiles || profiles.length < BATCH_SIZE) break
      }
    }

    recipientIds = [...new Set(recipientIds)]
    if (recipientIds.length === 0) {
      return NextResponse.json(
        { error: "Mesaj göndərmək üçün uyğun istifadəçi tapılmadı." },
        { status: 422 },
      )
    }

    // Create the notification record.
    const { data: notification, error: notificationError } = await supabase
      .from("notifications")
      .insert({
        id: notificationId,
        title,
        body: messageBody,
        body_preview: preview,
        type,
        sender_id: session.user.id,
      })
      .select("id")
      .single()

    if (notificationError || !notification) {
      console.error("Failed to create notification:", notificationError)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(notificationError)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Bildiriş yaradılmadı.",
        },
        { status: isNotificationSchemaUnavailable(notificationError) ? 503 : 500 }
      )
    }

    // Create recipient records in batches.
    for (let i = 0; i < recipientIds.length; i += BATCH_SIZE) {
      const batch = recipientIds.slice(i, i + BATCH_SIZE).map((userId) => ({
        notification_id: notification.id,
        user_id: userId,
        is_read: false,
      }))

      const { error: recipientsError } = await supabase
        .from("notification_recipients")
        .insert(batch)

      if (recipientsError) {
        console.error("Failed to create notification recipients:", recipientsError)
        const { error: cleanupError } = await supabase
          .from("notifications")
          .delete()
          .eq("id", notification.id)
        if (cleanupError) {
          console.error("Failed to roll back incomplete notification delivery:", cleanupError)
        }
        const { data: uploadedImages, error: imageListError } = await supabase
          .storage.from("message-images")
          .list(notification.id, { limit: 100 })
        if (imageListError) {
          console.error("Failed to list images for incomplete delivery:", imageListError)
        } else if (uploadedImages.length > 0) {
          const { error: imageCleanupError } = await supabase
            .storage.from("message-images")
            .remove(uploadedImages.map((image) => `${notification.id}/${image.name}`))
          if (imageCleanupError) {
            console.error("Failed to clean up images for incomplete delivery:", imageCleanupError)
          }
        }
        return NextResponse.json(
          {
            error: isNotificationSchemaUnavailable(recipientsError)
              ? NOTIFICATION_SCHEMA_ERROR
              : "Bildiriş bütün alıcılara çatdırılmadı. Heç bir natamam göndəriş saxlanılmadı.",
          },
          { status: isNotificationSchemaUnavailable(recipientsError) ? 503 : 500 }
        )
      }
    }

    let warning: string | undefined
    const referencedImagePaths = new Set(messageImagePaths(document))
    const { data: uploadedImages, error: imageListError } = await supabase
      .storage.from("message-images")
      .list(notification.id, { limit: 1000 })
    if (imageListError) {
      if (referencedImagePaths.size > 0) {
        console.error("Failed to list message images after delivery:", imageListError)
        warning = "Mesaj göndərildi, lakin istifadə olunmayan şəkilləri təmizləmək olmadı."
      }
    } else {
      const unusedImagePaths = uploadedImages
        .map((image) => `${notification.id}/${image.name}`)
        .filter((path) => !referencedImagePaths.has(path))
      if (unusedImagePaths.length > 0) {
        const { error: imageCleanupError } = await supabase
          .storage.from("message-images")
          .remove(unusedImagePaths)
        if (imageCleanupError) {
          console.error("Failed to clean up unused message images:", imageCleanupError)
          warning = "Mesaj göndərildi, lakin istifadə olunmayan şəkilləri təmizləmək olmadı."
        }
      }
    }

    return NextResponse.json({
      success: true,
      notificationId: notification.id,
      recipientCount: recipientIds.length,
      ...(warning ? { warning } : {}),
    })
  } catch (error) {
    console.error("Failed to send message:", error)
    return NextResponse.json(
      { error: "Məsaj göndərilə bilmədi. Server konfiqurasiyasını və verilənlər bazası əlaqəsini yoxlayın." },
      { status: 500 }
    )
  }
}
