import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { getAuthSession } from "@/lib/auth"
import {
  isNotificationSchemaUnavailable,
  NOTIFICATION_SCHEMA_ERROR,
} from "@/lib/notification-errors"
import { isValidMessageId } from "@/lib/messages"

const PAGE_SIZE = 50

async function getUserSession() {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return { session: null, response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 }) }
  }
  return { session, response: null }
}

export async function GET(request: Request) {
  const { session, response } = await getUserSession()
  if (response) return response

  const url = new URL(request.url)
  const requestedOffset = Number(url.searchParams.get("offset") ?? 0)
  const offset = Number.isSafeInteger(requestedOffset) ? Math.max(requestedOffset, 0) : 0
  const search = (url.searchParams.get("q") ?? "")
    .replace(/[%_,()"\\]/g, " ")
    .trim()
    .slice(0, 100)
  const filter = url.searchParams.get("filter")

  try {
    const supabase = createClient(await cookies())

    let listQuery = supabase
      .from("notification_recipients")
      .select(`
        id,
        is_read,
        read_at,
        created_at,
        notification:notifications!inner (
          id,
          title,
          body_preview,
          type,
          sender_id,
          created_at
        )
      `, { count: "exact" })
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })

    if (filter === "unread") listQuery = listQuery.eq("is_read", false)
    if (filter === "announcements") {
      listQuery = listQuery.eq("notification.type", "announcement")
    }
    if (search) {
      listQuery = listQuery.or(
        `title.ilike.%${search}%,body_preview.ilike.%${search}%`,
        { referencedTable: "notification" },
      )
    }

    const { data: recipients, error, count } = await listQuery.range(
      offset,
      offset + PAGE_SIZE - 1,
    )

    if (error) {
      console.error("Failed to load notifications:", error)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(error)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Bildirişləri yükləmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(error) ? 503 : 500 },
      )
    }

    interface NotificationRecipientRow {
      id: string
      is_read: boolean
      read_at: string | null
      created_at: string
      notification: {
            id: string
            title: string
            body_preview: string
            type: string
            sender_id: string | null
            created_at: string
          } | Array<{
            id: string
            title: string
            body_preview: string
            type: string
            sender_id: string | null
            created_at: string
          }>
    }

    const notifications = (recipients || []).map(
      (recipient: NotificationRecipientRow) => {
        const notification = Array.isArray(recipient.notification)
          ? recipient.notification[0]
          : recipient.notification
        return {
          id: notification.id,
          recipientId: recipient.id,
          title: notification.title,
          preview: notification.body_preview,
          type: notification.type,
          senderId: notification.sender_id,
          createdAt: notification.created_at,
          isRead: recipient.is_read,
          readAt: recipient.read_at,
          receivedAt: recipient.created_at,
        }
      },
    )

    const { count: unreadTotal, error: unreadError } = await supabase
      .from("notification_recipients")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", session.user.id)
      .eq("is_read", false)

    if (unreadError) {
      console.error("Failed to count unread notifications:", unreadError)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(unreadError)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Oxunmamış bildirişləri saymaq olmadı.",
        },
        { status: isNotificationSchemaUnavailable(unreadError) ? 503 : 500 },
      )
    }

    return NextResponse.json({
      data: notifications,
      count: count ?? 0,
      unreadCount: unreadTotal ?? 0,
      hasMore: offset + PAGE_SIZE < (count ?? 0),
    })
  } catch (error) {
    console.error("Failed to load notifications:", error)
    return NextResponse.json({ error: "Bildirişləri yükləmək olmadı." }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const { session, response } = await getUserSession()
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
    !isValidMessageId(body.id) ||
    !("isRead" in body) ||
    typeof body.isRead !== "boolean"
  ) {
    return NextResponse.json({ error: "Bildiriş məlumatları düzgün deyil." }, { status: 400 })
  }

  try {
    const supabase = createClient(await cookies())

    const { data: recipient, error: fetchError } = await supabase
      .from("notification_recipients")
      .select("id, user_id, is_read, read_at")
      .eq("notification_id", body.id)
      .eq("user_id", session.user.id)
      .maybeSingle()

    if (fetchError) {
      console.error("Failed to verify notification recipient:", fetchError)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(fetchError)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Bildiriş statusunu dəyişmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(fetchError) ? 503 : 500 },
      )
    }
    if (!recipient) {
      return NextResponse.json({ error: "Bildiriş tapılmadı." }, { status: 404 })
    }

    if (recipient.is_read !== body.isRead) {
      const { data, error } = await supabase
        .from("notification_recipients")
        .update({
          is_read: body.isRead,
          read_at: body.isRead ? new Date().toISOString() : null,
        })
        .eq("id", recipient.id)
        .eq("user_id", session.user.id)
        .eq("is_read", recipient.is_read)
        .select("id")
        .maybeSingle()

      if (error) {
        console.error("Failed to update notification:", error)
        return NextResponse.json(
          {
            error: isNotificationSchemaUnavailable(error)
              ? NOTIFICATION_SCHEMA_ERROR
              : "Bildiriş statusunu dəyişmək olmadı.",
          },
          { status: isNotificationSchemaUnavailable(error) ? 503 : 500 },
        )
      }

      if (!data) {
        const { data: latest, error: latestError } = await supabase
          .from("notification_recipients")
          .select("is_read")
          .eq("id", recipient.id)
          .eq("user_id", session.user.id)
          .maybeSingle()
        if (latestError || latest?.is_read !== body.isRead) {
          console.error("Notification read-state update was not persisted:", latestError)
          return NextResponse.json(
            { error: "Bildiriş statusunu dəyişmək olmadı." },
            { status: 500 },
          )
        }
      }
    }

    const { count, error: countError } = await supabase
      .from("notification_recipients")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", session.user.id)
      .eq("is_read", false)

    if (countError) {
      console.error("Failed to refresh unread notification count:", countError)
      return NextResponse.json(
        { error: "Status dəyişdi, lakin oxunmamış sayı yenilənmədi." },
        { status: 500 },
      )
    }

    return NextResponse.json({ success: true, unreadCount: count ?? 0 })
  } catch (error) {
    console.error("Failed to update notification:", error)
    return NextResponse.json({ error: "Bildiriş statusunu dəyişmək olmadı." }, { status: 500 })
  }
}
