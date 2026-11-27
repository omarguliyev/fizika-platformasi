import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { isNotificationSchemaUnavailable, NOTIFICATION_SCHEMA_ERROR } from "@/lib/notification-errors"
import { isValidMessageId } from "@/lib/messages"
import { createClient } from "@/utils/supabase/server"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: RouteContext) {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  }

  const { id } = await params
  if (!isValidMessageId(id)) {
    return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })
  }

  try {
    const supabase = createClient(await cookies())
    let recipient:
      | { id: string; is_read: boolean; read_at: string | null; created_at: string }
      | null = null

    if (session.user.role !== "admin") {
      const { data, error } = await supabase
        .from("notification_recipients")
        .select("id, is_read, read_at, created_at")
        .eq("notification_id", id)
        .eq("user_id", session.user.id)
        .maybeSingle()

      if (error) {
        console.error("Failed to verify notification recipient:", error)
        return NextResponse.json(
          {
            error: isNotificationSchemaUnavailable(error)
              ? NOTIFICATION_SCHEMA_ERROR
              : "Mesajı yükləmək olmadı.",
          },
          { status: isNotificationSchemaUnavailable(error) ? 503 : 500 },
        )
      }
      recipient = data
      if (!recipient) {
        return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })
      }

      if (!recipient.is_read) {
        const { data: updated, error: updateError } = await supabase
          .from("notification_recipients")
          .update({ is_read: true, read_at: new Date().toISOString() })
          .eq("id", recipient.id)
          .eq("user_id", session.user.id)
          .eq("is_read", false)
          .select("is_read, read_at")
          .maybeSingle()

        if (updateError) {
          console.error("Failed to mark notification as read:", updateError)
          return NextResponse.json(
            {
              error: isNotificationSchemaUnavailable(updateError)
                ? NOTIFICATION_SCHEMA_ERROR
                : "Mesaj oxunmuş kimi qeyd edilə bilmədi.",
            },
            { status: isNotificationSchemaUnavailable(updateError) ? 503 : 500 },
          )
        }

        if (updated) {
          recipient = {
            ...recipient,
            is_read: updated.is_read,
            read_at: updated.read_at,
          }
        } else {
          const { data: latest, error: latestError } = await supabase
            .from("notification_recipients")
            .select("id, is_read, read_at, created_at")
            .eq("id", recipient.id)
            .eq("user_id", session.user.id)
            .maybeSingle()
          if (latestError || !latest?.is_read) {
            console.error("Notification read state did not persist:", latestError)
            return NextResponse.json(
              { error: "Mesaj oxunmuş kimi qeyd edilə bilmədi." },
              { status: 500 },
            )
          }
          recipient = latest
        }
      }
    }

    const { data: notification, error: notificationError } = await supabase
      .from("notifications")
      .select("id, title, body, type, sender_id, created_at")
      .eq("id", id)
      .maybeSingle()

    if (notificationError) {
      console.error("Failed to load notification detail:", notificationError)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(notificationError)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Mesajı yükləmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(notificationError) ? 503 : 500 },
      )
    }
    if (!notification) return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })

    let unreadCount: number | null = null
    if (session.user.role !== "admin") {
      const { count, error: countError } = await supabase
        .from("notification_recipients")
        .select("id", { head: true, count: "exact" })
        .eq("user_id", session.user.id)
        .eq("is_read", false)
      if (countError) {
        console.error("Failed to refresh unread notification count:", countError)
      } else {
        unreadCount = count ?? 0
      }
    }

    return NextResponse.json({
      data: {
        id: notification.id,
        title: notification.title,
        body: notification.body,
        type: notification.type,
        senderId: notification.sender_id,
        createdAt: notification.created_at,
        isRead: recipient?.is_read ?? true,
        readAt: recipient?.read_at ?? null,
      },
      unreadCount,
    })
  } catch (error) {
    console.error("Failed to load notification detail:", error)
    return NextResponse.json({ error: "Mesajı yükləmək olmadı." }, { status: 500 })
  }
}
