import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { getAuthSession } from "@/lib/auth"
import {
  isNotificationSchemaUnavailable,
  NOTIFICATION_SCHEMA_ERROR,
} from "@/lib/notification-errors"

export async function POST() {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  }

  try {
    const supabase = createClient(await cookies())

    const now = new Date().toISOString()

    const { error } = await supabase
      .from("notification_recipients")
      .update({ is_read: true, read_at: now })
      .eq("user_id", session.user.id)
      .eq("is_read", false)

    if (error) {
      console.error("Failed to mark all notifications as read:", error)
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(error)
            ? NOTIFICATION_SCHEMA_ERROR
            : "Bildirişləri oxunmuş etmək olmadı.",
        },
        { status: isNotificationSchemaUnavailable(error) ? 503 : 500 },
      )
    }

    return NextResponse.json({ success: true, unreadCount: 0 })
  } catch (error) {
    console.error("Failed to mark all notifications as read:", error)
    return NextResponse.json({ error: "Bildirişləri oxunmuş etmək olmadı." }, { status: 500 })
  }
}
