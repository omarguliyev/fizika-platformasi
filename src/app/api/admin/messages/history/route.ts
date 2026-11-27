import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { getAuthSession } from "@/lib/auth"
import {
  isNotificationSchemaUnavailable,
  NOTIFICATION_SCHEMA_ERROR,
} from "@/lib/notification-errors"

const PAGE_SIZE = 50
const RECIPIENT_PAGE_SIZE = 1000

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

export async function GET(request: Request) {
  const { session, response } = await authorizeAdmin()
  if (response) return response

  const url = new URL(request.url)
  const requestedOffset = Number(url.searchParams.get("offset") ?? 0)
  const offset = Number.isSafeInteger(requestedOffset) ? Math.max(requestedOffset, 0) : 0

  try {
    const supabase = createClient(await cookies())

    const [notifications, countResult] = await Promise.all([
      supabase
        .from("notifications")
        .select(
          `
          id,
          title,
          body_preview,
          type,
          created_at,
          sender_id
        `
        )
        .eq("sender_id", session.user.id)
        .order("created_at", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1),
      supabase
        .from("notifications")
        .select("id", { head: true, count: "exact" })
        .eq("sender_id", session.user.id),
    ])
    const count = countResult.count ?? 0

    if (countResult.error) {
      console.error("Failed to count message history:", countResult.error)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(countResult.error)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Göndərilmiş mesajları yükləmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(countResult.error) ? 503 : 500 }
      )
    }

    if (notifications.error) {
      console.error("Failed to load message history:", notifications.error)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(notifications.error)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Göndərilmiş mesajları yükləmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(notifications.error) ? 503 : 500 }
      )
    }

    interface HistoryNotification {
      id: string
      title: string
      body_preview: string
      type: string
      created_at: string
      sender_id: string
    }

    const messages = (notifications.data || []) as HistoryNotification[]
    const notificationIds = messages.map((message) => message.id)
    const recipientsByMessage = new Map<
      string,
      Array<{ user_id: string; is_read: boolean }>
    >()

    for (let offset = 0; notificationIds.length > 0; offset += RECIPIENT_PAGE_SIZE) {
      const { data: recipients, error: recipientsError } = await supabase
        .from("notification_recipients")
        .select("notification_id, user_id, is_read")
        .in("notification_id", notificationIds)
        .order("notification_id", { ascending: true })
        .order("user_id", { ascending: true })
        .range(offset, offset + RECIPIENT_PAGE_SIZE - 1)

      if (recipientsError) {
        console.error("Failed to load sent-message recipient states:", recipientsError)
        return NextResponse.json(
          {
            error: isNotificationSchemaUnavailable(recipientsError)
              ? NOTIFICATION_SCHEMA_ERROR
              : "Mesaj oxunma statistikalarını yükləmək olmadı.",
          },
          { status: isNotificationSchemaUnavailable(recipientsError) ? 503 : 500 },
        )
      }

      for (const recipient of recipients ?? []) {
        const current = recipientsByMessage.get(recipient.notification_id) ?? []
        current.push({ user_id: recipient.user_id, is_read: recipient.is_read })
        recipientsByMessage.set(recipient.notification_id, current)
      }
      if (!recipients || recipients.length < RECIPIENT_PAGE_SIZE) break
    }

    const individualRecipientIds = [
      ...new Set(
        messages
          .filter((message) => message.type === "individual")
          .flatMap((message) =>
            (recipientsByMessage.get(message.id) ?? []).map(
              (recipient) => recipient.user_id,
            ),
          ),
      ),
    ]
    const profilesById = new Map<string, { username: string | null; display_name: string | null }>()
    if (individualRecipientIds.length > 0) {
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, username, display_name")
        .in("id", individualRecipientIds)

      if (profilesError) {
        console.error("Failed to load recipient identities for message history:", profilesError)
        return NextResponse.json(
          { error: "Alıcı məlumatlarını yükləmək olmadı." },
          { status: 500 },
        )
      }
      for (const profile of profiles ?? []) {
        profilesById.set(profile.id, {
          username: profile.username,
          display_name: profile.display_name,
        })
      }
    }

    const history = messages.map((n) => {
      const recipients = recipientsByMessage.get(n.id) ?? []
      const isAnnouncement = n.type === "announcement"
      const totalRecipients = recipients.length
      const readCount = recipients.filter((recipient) => recipient.is_read).length
      const individualRecipient = recipients[0]
      const profile = individualRecipient
        ? profilesById.get(individualRecipient.user_id)
        : null
      const displayName =
        profile?.display_name || profile?.username || individualRecipient?.user_id || null
      const recipientScope = isAnnouncement
        ? "Bütün istifadəçilər"
        : displayName && profile?.username
          ? `${displayName} (@${profile.username})`
          : displayName

      return {
        id: n.id,
        title: n.title,
        preview: n.body_preview,
        type: n.type,
        recipientScope,
        recipientIsRead: isAnnouncement ? null : individualRecipient?.is_read ?? null,
        senderId: n.sender_id,
        sentAt: n.created_at,
        recipientCount: totalRecipients,
        readCount,
        unreadCount: totalRecipients - readCount,
      }
    })

    return NextResponse.json({
      data: history,
      count,
      hasMore: offset + PAGE_SIZE < count,
    })
  } catch (error) {
    console.error("Failed to load message history:", error)
    return NextResponse.json(
      { error: "Göndərilmiş mesajları yükləmək olmadı." },
      { status: 500 }
    )
  }
}
