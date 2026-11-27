type NotificationDatabaseError = {
  code?: string | null
} | null | undefined

export function isNotificationSchemaUnavailable(
  error: NotificationDatabaseError,
): boolean {
  return (
    error?.code === "PGRST205" ||
    error?.code === "PGRST204" ||
    error?.code === "42P01" ||
    error?.code === "42703"
  )
}

export const NOTIFICATION_SCHEMA_ERROR =
  "Bildiriş sxemi Supabase Data API-də hazır deyil. " +
  "Bildiriş miqrasiyalarını tətbiq edib schema cache-i yeniləyin."
