import Image from "next/image"
import Link from "next/link"
import { AvatarEditor } from "@/components/AvatarEditor"
import { ChangePasswordForm } from "@/components/auth/change-password-form"
import { PageShell } from "@/components/layout/page-shell"
import { UsernameForm } from "@/components/profile/username-form"
import { XpHistory as XpHistoryChart } from "@/components/profile/xp-history"
import {
  type ContestHistoryRow,
  type ProfileSidebarData,
  type ProfileStatistics,
  type ProfileSubmissionRow,
  type ProfileTab,
  type ProblemsetRow,
  type PublicProfile,
  type XpHistory,
} from "@/lib/profile-data"

type ProfilePageViewProps = {
  profile: PublicProfile
  email?: string | null
  isOwner: boolean
  activeTab: ProfileTab
  profileHref: string
  tabBaseHref: string
  statistics: ProfileStatistics
  sidebar: ProfileSidebarData
  xpHistory: XpHistory
  contests?: ContestHistoryRow[]
  submissions?: ProfileSubmissionRow[]
  problemset?: ProblemsetRow[]
}

const tabLabels: { id: ProfileTab; label: string }[] = [
  { id: "profile", label: "PROFİL" },
  { id: "settings", label: "AYARLAR" },
  { id: "contests", label: "KONTESTLƏR" },
  { id: "submissions", label: "GÖNDƏRİŞLƏR" },
  { id: "problemset", label: "MƏSƏLƏ TOPLUSU" },
  { id: "achievements", label: "NAİLİYYƏTLƏR" },
]

function formatDate(value: string | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("az-AZ", { year: "numeric", month: "short", day: "numeric" })
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—"
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("az-AZ", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
}

function Panel({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="border border-border bg-background">
      <h2 className="border-b border-border bg-surface-muted px-3 py-2 text-xs font-semibold text-foreground">
        {title}
      </h2>
      <div className="p-3 text-[13px]">{children}</div>
    </section>
  )
}

function EmptyMessage({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-[13px] text-muted-foreground">{children}</p>
}

function ProfileSummary({
  profile,
  email,
  isOwner,
  profileHref,
  statistics,
}: Pick<
  ProfilePageViewProps,
  "profile" | "email" | "isOwner" | "profileHref" | "statistics"
>) {
  const username = profile.username ?? "İstifadəçi"

  return (
    <section className="border border-border bg-background">
      <div className="border-b border-border bg-surface-muted px-3 py-2 text-xs font-semibold">
        İştirakçı profili
      </div>
      <div className="grid grid-cols-1 gap-4 p-3 sm:grid-cols-[minmax(0,1fr)_220px] sm:gap-6 sm:p-5">
        <div className="min-w-0">
          <h1 className="break-words text-[24px] font-semibold leading-tight text-foreground">
            <Link href={profileHref} className="underline decoration-transparent hover:decoration-current">
              {username}
            </Link>
          </h1>
          {profile.display_name && (
            <p className="mt-1 text-[13px] text-muted-foreground">{profile.display_name}</p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {isOwner ? "E-poçt" : "Qeydiyyat"}:{" "}
            <span className="text-foreground">
              {isOwner && email ? email : formatDate(profile.created_at)}
            </span>
          </p>
          <div className="mt-4 max-w-xl border-t border-border pt-2">
            <table className="w-full border-collapse text-[13px]">
              <tbody>
                <tr className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    XP üzrə yer
                  </th>
                  <td className="py-1.5 text-foreground">
                    {statistics.rank ? `#${statistics.rank}` : "—"}
                  </td>
                </tr>
                <tr className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    XP
                  </th>
                  <td className="py-1.5 font-medium tabular-nums text-foreground">{profile.xp}</td>
                </tr>
                <tr className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    Kontestlər
                  </th>
                  <td className="py-1.5 tabular-nums text-foreground">{statistics.contestCount}</td>
                </tr>
                <tr className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    Həll olunmuş məsələlər
                  </th>
                  <td className="py-1.5 tabular-nums text-foreground">
                    {statistics.solvedCount ?? "—"}
                  </td>
                </tr>
                <tr className="border-b border-border">
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    Məsələ toplusu həlləri
                  </th>
                  <td className="py-1.5 tabular-nums text-foreground">
                    {statistics.problemsetSolvedCount ?? "—"}
                  </td>
                </tr>
                <tr>
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    Göndərişlər
                  </th>
                  <td className="py-1.5 tabular-nums text-foreground">{statistics.submissionCount}</td>
                </tr>
                <tr>
                  <th scope="row" className="py-1.5 pr-4 text-left font-normal text-muted-foreground">
                    Qeydiyyat tarixi
                  </th>
                  <td className="py-1.5 text-foreground">{formatDate(profile.created_at)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {profile.level && (
            <p className="mt-3 text-xs text-muted-foreground">
              Bölmə: <span className="text-foreground">{profile.level}</span>
            </p>
          )}
        </div>
        <div className="flex items-start justify-start sm:justify-end">
          {isOwner ? (
            <AvatarEditor username={username} avatarUrl={profile.avatar_url} />
          ) : profile.avatar_url ? (
            <Image
              src={profile.avatar_url}
              alt={`${username} profil şəkli`}
              width={240}
              height={240}
              className="h-36 w-36 border border-border object-contain sm:h-[220px] sm:w-[220px]"
            />
          ) : (
            <div className="flex h-36 w-36 items-center justify-center border border-border bg-surface-muted text-4xl text-muted-foreground sm:h-[220px] sm:w-[220px]">
              {username.slice(0, 1).toLocaleUpperCase("az-AZ")}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function ContestsTable({ rows }: { rows: ContestHistoryRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[700px] border-collapse text-left text-[13px]">
        <thead className="bg-surface-muted text-[11px] text-muted-foreground">
          <tr>
            <th className="border-b border-border px-3 py-2 font-medium">Kontest</th>
            <th className="border-b border-border px-3 py-2 font-medium">Bölmə</th>
            <th className="border-b border-border px-3 py-2 font-medium">Tarix</th>
            <th className="border-b border-border px-3 py-2 font-medium">Yer</th>
            <th className="border-b border-border px-3 py-2 font-medium">Bal</th>
            <th className="border-b border-border px-3 py-2 font-medium">Reytinq fərqi</th>
            <th className="border-b border-border px-3 py-2 font-medium">Nəticə</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2">
                <Link href={`/contests/${encodeURIComponent(row.id)}`} className="underline hover:no-underline">
                  {row.title}
                </Link>
              </td>
              <td className="px-3 py-2">{row.division ?? "—"}</td>
              <td className="whitespace-nowrap px-3 py-2">{formatDate(row.date)}</td>
              <td className="px-3 py-2">{row.rank ?? "—"}</td>
              <td className="px-3 py-2 tabular-nums">{row.points ?? "—"}</td>
              <td className="px-3 py-2">{row.ratingChange ?? "—"}</td>
              <td className="px-3 py-2">{row.result}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-4">
                <EmptyMessage>Kontest nəticəsi yoxdur.</EmptyMessage>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function SubmissionsTable({ rows }: { rows: ProfileSubmissionRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] border-collapse text-left text-[13px]">
        <thead className="bg-surface-muted text-[11px] text-muted-foreground">
          <tr>
            <th className="border-b border-border px-3 py-2 font-medium">Məsələ</th>
            <th className="border-b border-border px-3 py-2 font-medium">Mənbə</th>
            <th className="border-b border-border px-3 py-2 font-medium">Tarix</th>
            <th className="border-b border-border px-3 py-2 font-medium">Nəticə</th>
            <th className="border-b border-border px-3 py-2 font-medium">Bal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2">{row.problem}</td>
              <td className="px-3 py-2">{row.source}</td>
              <td className="whitespace-nowrap px-3 py-2">{formatDateTime(row.submittedAt)}</td>
              <td className="px-3 py-2">{row.verdict}</td>
              <td className="px-3 py-2 tabular-nums">{row.points ?? "—"}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="px-3 py-4">
                <EmptyMessage>Göndəriş yoxdur.</EmptyMessage>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function ProblemsetTable({ rows }: { rows: ProblemsetRow[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] border-collapse text-left text-[13px]">
        <thead className="bg-surface-muted text-[11px] text-muted-foreground">
          <tr>
            <th className="border-b border-border px-3 py-2 font-medium">Məsələ</th>
            <th className="border-b border-border px-3 py-2 font-medium">Vəziyyət</th>
            <th className="border-b border-border px-3 py-2 font-medium">Son fəaliyyət</th>
            <th className="border-b border-border px-3 py-2 font-medium">Bal</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-border last:border-0">
              <td className="px-3 py-2">{row.problem}</td>
              <td className="px-3 py-2">{row.status}</td>
              <td className="whitespace-nowrap px-3 py-2">{formatDateTime(row.updatedAt)}</td>
              <td className="px-3 py-2 tabular-nums">{row.points ?? "—"}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={4} className="px-3 py-4">
                <EmptyMessage>Məsələ toplusunda fəaliyyət yoxdur.</EmptyMessage>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

function ProfileContent({
  activeTab,
  profile,
  email,
  isOwner,
  profileHref,
  statistics,
  xpHistory,
  contests,
  submissions,
  problemset,
}: ProfilePageViewProps) {
  switch (activeTab) {
    case "settings":
      return (
        <div className="space-y-3">
          <Panel title="Profil ayarları">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_240px]">
              <div>
                <UsernameForm username={profile.username} />
                <p className="mt-1">
                  E-poçt: <span className="font-medium text-foreground">{email ?? "—"}</span>
                </p>
              </div>
              <AvatarEditor username={profile.username ?? "student"} avatarUrl={profile.avatar_url} />
            </div>
          </Panel>
          <Panel title="Şifrə">
            <p className="mb-3 text-xs text-muted-foreground">
              Cari şifrənizi təsdiqləyərək hesabınız üçün yeni şifrə seçin.
            </p>
            <ChangePasswordForm />
          </Panel>
        </div>
      )
    case "contests":
      return <ContestsTable rows={contests ?? []} />
    case "submissions":
      return <SubmissionsTable rows={submissions ?? []} />
    case "problemset":
      return <ProblemsetTable rows={problemset ?? []} />
    case "achievements":
      return (
        <EmptyMessage>
          Platformada profil nailiyyətləri üçün qeydə alınmış məlumat yoxdur.
        </EmptyMessage>
      )
    default:
      return (
        <div className="space-y-3">
          <ProfileSummary
            profile={profile}
            email={email}
            isOwner={isOwner}
            profileHref={profileHref}
            statistics={statistics}
          />
        </div>
      )
  }
}

function Sidebar({ data }: { data: ProfileSidebarData }) {
  return (
    <aside className="space-y-3">
      <Panel title="Növbəti kontest">
        {data.upcomingContest ? (
          <div>
            <Link
              href={`/contests/${encodeURIComponent(data.upcomingContest.id)}`}
              className="font-medium underline hover:no-underline"
            >
              {data.upcomingContest.title}
            </Link>
            <p className="mt-1 text-xs text-muted-foreground">
              {formatDateTime(data.upcomingContest.startsAt)}
            </p>
          </div>
        ) : (
          <EmptyMessage>
            {data.upcomingContestUnavailable
              ? "Kontest məlumatı hazırda əlçatan deyil."
              : "Yaxınlaşan kontest yoxdur."}
          </EmptyMessage>
        )}
      </Panel>
      <Panel title="XP reytinqi">
        {data.topUsers.length ? (
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="text-left text-[11px] text-muted-foreground">
                <th className="pb-1 font-medium">Yer</th>
                <th className="pb-1 font-medium">İstifadəçi</th>
                <th className="pb-1 text-right font-medium">XP</th>
              </tr>
            </thead>
            <tbody>
              {data.topUsers.map((user, index) => (
                <tr key={user.id} className="border-t border-border">
                  <td className="py-1.5 pr-2 tabular-nums">{index + 1}</td>
                  <td className="max-w-28 truncate py-1.5">
                    {user.username ? (
                      <Link
                        href={`/users/${encodeURIComponent(user.username)}`}
                        className="underline hover:no-underline"
                      >
                        {user.username}
                      </Link>
                    ) : (
                      "İstifadəçi"
                    )}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{user.xp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyMessage>
            {data.rankingsUnavailable
              ? "Reytinq məlumatı hazırda əlçatan deyil."
              : "Reytinq məlumatı yoxdur."}
          </EmptyMessage>
        )}
        <Link href="/rankings" className="mt-2 inline-block text-xs underline hover:no-underline">
          Bütün reytinq cədvəli
        </Link>
      </Panel>
      <Panel title="Nailiyyətlər">
        <EmptyMessage>Platformada qeydə alınmış nailiyyət yoxdur.</EmptyMessage>
      </Panel>
    </aside>
  )
}

export function ProfilePageView(props: ProfilePageViewProps) {
  const tabs = tabLabels.filter((tab) => tab.id !== "settings" || props.isOwner)

  return (
    <PageShell className="bg-background">
      <div className="mx-auto w-full max-w-[1360px] px-3 pb-6 pt-3 sm:px-5">
        <nav
          aria-label="Profil bölmələri"
          className="mb-3 flex overflow-x-auto border-b border-border bg-background"
        >
          {tabs.map((tab) => {
            const href =
              tab.id === "settings"
                ? props.isOwner
                  ? "/profile?tab=settings"
                  : "#"
                : `${props.tabBaseHref}?tab=${tab.id}`
            const active = tab.id === props.activeTab
            return (
              <Link
                key={tab.id}
                href={href}
                aria-current={active ? "page" : undefined}
                className={[
                  "shrink-0 border-b-2 px-3 py-2 text-[11px] font-semibold tracking-wide",
                  active
                    ? "border-accent bg-surface-muted text-foreground"
                    : "border-transparent text-muted-foreground hover:text-accent",
                ].join(" ")}
              >
                {tab.label}
              </Link>
            )
          })}
        </nav>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(230px,1fr)]">
          <section className="min-w-0 space-y-3 border border-border bg-background p-3 sm:p-4">
            {props.statistics.warning && (
              <p
                role="status"
                className="border border-border bg-surface-muted px-3 py-2 text-xs text-muted-foreground"
              >
                {props.statistics.warning}
              </p>
            )}
            <ProfileContent {...props} />
          </section>
          <Sidebar data={props.sidebar} />
        </div>
      </div>
    </PageShell>
  )
}
