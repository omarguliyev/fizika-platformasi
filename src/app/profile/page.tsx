import { redirect } from "next/navigation"
import Link from "next/link"
import { cookies } from "next/headers"
import {
  getAuthSessionOrThrowOnUnavailable,
  type AppSession,
} from "@/lib/auth"
import {
  loadContestHistory,
  loadXpTransactionHistory,
  loadProfileSidebar,
  loadProfileStatistics,
  loadProfileSubmissions,
  loadProblemsetHistory,
  parseProfileTab,
} from "@/lib/profile-data"
import { ProfilePageView } from "@/components/profile/profile-page-view"
import { PageShell } from "@/components/layout/page-shell"
import { createClient } from "@/utils/supabase/server"

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  let session: AppSession | null
  try {
    session = await getAuthSessionOrThrowOnUnavailable()
  } catch (error) {
    console.error("Could not verify session for profile page:", error)
    return (
      <PageShell>
        <div className="container py-10">
          <section
            role="alert"
            className="mx-auto max-w-xl border border-border bg-background p-5"
          >
            <h1 className="text-base font-semibold text-foreground">
              Profil hazırda yüklənə bilmir
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Giriş xidmətinə qoşulmaq mümkün olmadı. Bir az sonra yenidən cəhd edin.
            </p>
            <Link
              href="/profile"
              className="mt-3 inline-block text-sm text-accent underline hover:no-underline"
            >
              Yenidən yoxla
            </Link>
          </section>
        </div>
      </PageShell>
    )
  }
  if (!session?.user?.id || session.user.role !== "user") {
    redirect("/login?callbackUrl=%2Fprofile")
  }

  const params = await searchParams
  const activeTab = parseProfileTab(params.tab)
  const supabase = createClient(await cookies())
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, username, display_name, avatar_url, xp, level, created_at",
    )
    .eq("id", session.user.id)
    .maybeSingle()
  if (profileError) {
    console.error("Could not load own profile:", {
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
        : "Profili yükləmək olmadı.",
      { cause: profileError },
    )
  }
  if (!profile) {
    throw new Error("İstifadəçi profili tapılmadı.")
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
      loadProfileStatistics(profile, supabase, true),
      loadProfileSidebar(supabase),
      loadXpTransactionHistory(profile.id, profile.xp),
      activeTab === "contests"
        ? loadContestHistory(profile.id, supabase, true)
        : Promise.resolve(undefined),
      activeTab === "submissions"
        ? loadProfileSubmissions(profile.id, supabase, true)
        : Promise.resolve(undefined),
      activeTab === "problemset"
        ? loadProblemsetHistory(profile.id, supabase, true)
        : Promise.resolve(undefined),
    ])

  return (
    <ProfilePageView
      profile={profile}
      email={session.user.email}
      isOwner
      activeTab={activeTab}
      profileHref={
        profile.username
          ? `/users/${encodeURIComponent(profile.username)}`
          : "/profile"
      }
      tabBaseHref="/profile"
      statistics={statistics}
      sidebar={sidebar}
      xpHistory={xpHistory}
      contests={contests}
      submissions={submissions}
      problemset={problemset}
    />
  )
}
