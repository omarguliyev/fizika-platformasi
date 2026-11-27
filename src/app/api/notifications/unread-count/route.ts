import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { getAuthSession } from "@/lib/auth"
import {
  isNotificationSchemaUnavailable,
  NOTIFICATION_SCHEMA_ERROR,
} from "@/lib/notification-errors"

export async function GET() {
  try {
    const supabase = createClient(await cookies())
    const session = await getAuthSession(supabase)
    if (!session?.user.id) {
      return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
    }

    const { count, error } = await supabase
      .from("notification_recipients")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", session.user.id)
      .eq("is_read", false)

    if (error) {
      console.error("Failed to count unread notifications:", error)
      const permissionDenied = error.code === "42501"
      return NextResponse.json(
        {
          error: isNotificationSchemaUnavailable(error)
            ? NOTIFICATION_SCHEMA_ERROR
            : permissionDenied
              ? "Bildiriş cədvəlləri üçün authenticated icazələri sazlanmayıb. Supabase notification migration-ını yoxlayın."
            : "Oxunmamış bildirişləri saymaq olmadı.",
        },
        {
          status:
            isNotificationSchemaUnavailable(error) || permissionDenied
              ? 503
              : 500,
        },
      )
    }

    return NextResponse.json({ unreadCount: count ?? 0 })
  } catch (error) {
    console.error("Failed to count unread notifications:", error)
    return NextResponse.json({ error: "Oxunmamış bildirişləri saymaq olmadı." }, { status: 500 })
  }
}
