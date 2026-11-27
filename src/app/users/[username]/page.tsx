import { notFound, redirect } from "next/navigation"
import { cookies } from "next/headers"
import { ProfilePageView } from "@/components/profile/profile-page-view"
import { getAuthSession } from "@/lib/auth"
import {
  loadContestHistory,
  loadXpTransactionHistory,
  loadProfileSidebar,
  loadProfileStatistics,
  loadProfileSubmissions,
  loadProblemsetHistory,
  parseProfileTab,
} from "@/lib/profile-data"
import { createClient } from "@/utils/supabase/server"

export default async function PublicUserProfile({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  const [{ username }, query] = await Promise.all([params, searchParams])
  const supabase = createClient(await cookies())
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, avatar_url, xp, level, created_at",
    )
    .eq("username", username)
    .maybeSingle()
  if (profileError) {
    console.error("Could not load public profile:", {
      code: profileError.code,
      message: profileError.message,
      details: profileError.details,
      hint: profileError.hint,
    })
    const schemaOutOfDate =
      profileError.code === "42703" || profileError.code === "PGRST204"
    throw new Error(
      schemaOutOfDate
        ? "Supabase profil sxemi yenilənməyib. 20261105174519_performance_based_contest_rewards.sql migration-ını tətbiq edin."
        : "İctimai profili yükləmək olmadı.",
      { cause: profileError },
    )
  }
  if (!profile) notFound()

  const viewer = await getAuthSession(supabase)
  const isOwner = viewer?.user.id === profile.id
  const requestedTab = parseProfileTab(query.tab)
  if (requestedTab === "settings") {
    if (isOwner) redirect("/profile?tab=settings")
    redirect(`/users/${encodeURIComponent(username)}`)
  }

  const [
    statistics,
    sidebar,
    xpHistory,
    contests,
    submissions,
    problemset,
  ] =
    await Promise.all([
      loadProfileStatistics(profile, supabase, isOwner),
      loadProfileSidebar(supabase),
      loadXpTransactionHistory(profile.id, profile.xp),
      requestedTab === "contests"
        ? loadContestHistory(profile.id, supabase, isOwner)
        : Promise.resolve(undefined),
      requestedTab === "submissions"
        ? loadProfileSubmissions(profile.id, supabase, isOwner)
        : Promise.resolve(undefined),
      requestedTab === "problemset"
        ? loadProblemsetHistory(profile.id, supabase, isOwner)
        : Promise.resolve(undefined),
    ])

  return (
    <ProfilePageView
      profile={profile}
      isOwner={isOwner}
      activeTab={requestedTab}
      profileHref={`/users/${encodeURIComponent(username)}`}
      tabBaseHref={`/users/${encodeURIComponent(username)}`}
      statistics={statistics}
      sidebar={sidebar}
      xpHistory={xpHistory}
      contests={contests}
      submissions={submissions}
      problemset={problemset}
    />
  )
}
