type ContestSchemaError = {
  code?: string | null
  message?: string | null
} | null | undefined

export function isContestFinalizationColumnsUnavailable(
  error: ContestSchemaError,
): boolean {
  return (
    error?.code === "42703" &&
    /(?:finalization_status|finalization_error)/i.test(error.message ?? "")
  )
}

export function isContestSchemaUnavailable(error: ContestSchemaError): boolean {
  return (
    error?.code === "PGRST205" ||
    error?.code === "PGRST204" ||
    error?.code === "42P01" ||
    error?.code === "42703"
  )
}

export const CONTEST_SCHEMA_MIGRATION =
  "supabase/migrations/20261105174519_performance_based_contest_rewards.sql"

export const CONTEST_SCHEMA_ERROR =
  `Kontest mükafat sxemi Supabase-də hazır deyil. ${CONTEST_SCHEMA_MIGRATION} ` +
  "migration-ını tətbiq edin və PostgREST sxem keşini yeniləyin."
