import { redirect } from "next/navigation"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import prisma from "@/lib/prisma"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { SectionHeader, SectionTitle, SectionDescription } from "@/components/ui/section"
import { EmptyState } from "@/components/ui/loading"

const STAT_CARDS: {
  title: string
  value: number
  subtitle: string
  icon: string
  iconClass: string
}[] = [
  {
    title: "Toplam Resurs",
    value: 0,
    subtitle: "Bu ay yeni resurs əlavə edildi",
    icon: "📄",
    iconClass: "bg-surface-muted text-muted-foreground",
  },
  {
    title: "AI Söhbətlər",
    value: 0,
    subtitle: "Bu ay yeni söhbət",
    icon: "🤖",
    iconClass: "bg-surface-info text-info",
  },
  {
    title: "Yüklənən PDF",
    value: 0,
    subtitle: "Ümumi kitab və PDF resursları",
    icon: "📚",
    iconClass: "bg-surface-muted text-muted-foreground",
  },
  {
    title: "Aktif İstifadəçilər",
    value: 0,
    subtitle: "Bu ay yeni istifadəçi",
    icon: "👥",
    iconClass: "bg-surface-success text-success",
  },
]

export default async function AdminDashboard() {
  const session = await getAuthSession()
  if (!session?.user?.id || session.user.role !== "admin") {
    redirect("/admin/login")
  }

  const startOfMonth = new Date()
  startOfMonth.setDate(1)
  startOfMonth.setHours(0, 0, 0, 0)
  const supabase = createClient(await cookies())
  const monthStart = startOfMonth.toISOString()

  let resourceCount = 0
  let resourcesThisMonth = 0
  let pdfCount = 0
  let userCount = 0
  let usersThisMonth = 0
  let conversationCount = 0
  let conversationsThisMonth = 0
  let recentResources: {
    id: string
    title: string
    resourceType: string
    createdAt: Date
  }[] = []

  try {
    const [statsResult, recentResourcesResult, convCount, convMonthCount] = await Promise.all([
      supabase.rpc("get_admin_dashboard_stats", { p_month_start: monthStart }),
      supabase
        .from("resources")
        .select("id, title, resource_type, created_at")
        .order("created_at", { ascending: false })
        .limit(5),
      prisma.aIConversation.count().catch(() => 0),
      prisma.aIConversation
        .count({ where: { createdAt: { gte: startOfMonth } } })
        .catch(() => 0),
    ])

    conversationCount = convCount
    conversationsThisMonth = convMonthCount

    if (statsResult.data) {
      const stats = statsResult.data as {
        resource_count?: number
        resources_this_month?: number
        pdf_count?: number
        user_count?: number
        users_this_month?: number
      }
      resourceCount = stats.resource_count ?? 0
      resourcesThisMonth = stats.resources_this_month ?? 0
      pdfCount = stats.pdf_count ?? 0
      userCount = stats.user_count ?? 0
      usersThisMonth = stats.users_this_month ?? 0
    } else {
      if (statsResult.error) {
        console.warn("RPC get_admin_dashboard_stats error, falling back to direct queries:", statsResult.error.message)
      }
      const [resCount, usersCnt] = await Promise.all([
        supabase.from("resources").select("id", { count: "exact", head: true }),
        supabase.from("profiles").select("id", { count: "exact", head: true }),
      ])
      resourceCount = resCount.count ?? 0
      userCount = usersCnt.count ?? 0
    }

    if (Array.isArray(recentResourcesResult.data)) {
      recentResources = recentResourcesResult.data.map((resource) => ({
        id: resource.id,
        title: resource.title,
        resourceType: resource.resource_type,
        createdAt: new Date(resource.created_at),
      }))
    }
  } catch (err) {
    console.error("Failed to load admin dashboard data:", err)
  }

  const statCards = [
    { ...STAT_CARDS[0], value: resourceCount, subtitle: `Bu ay ${resourcesThisMonth} yeni resurs əlavə edildi` },
    { ...STAT_CARDS[1], value: conversationCount, subtitle: `Bu ay ${conversationsThisMonth} yeni söhbət` },
    { ...STAT_CARDS[2], value: pdfCount },
    { ...STAT_CARDS[3], value: userCount, subtitle: `Bu ay ${usersThisMonth} yeni istifadəçi` },
  ]

  return (
    <div className="space-y-8">
      <SectionHeader>
        <SectionTitle>Admin Panel</SectionTitle>
        <SectionDescription>
          Platformanızın zentral idarə mərkəzi. Resursları, kontestləri,
          istifadəçiləri və sistem ayarlarını buradan nəzarət edin.
        </SectionDescription>
      </SectionHeader>

      {/* Stats cards */}
      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-6">
        {statCards.map((card) => (
          <Card key={card.title} variant="elevated" className="overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {card.title}
              </CardTitle>
              <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${card.iconClass}`}>
                {card.icon}
              </div>
            </CardHeader>
            <CardDescription className="mt-1 text-3xl font-bold text-foreground">
              {card.value}
            </CardDescription>
            <p className="mt-1 text-sm text-muted-foreground">{card.subtitle}</p>
          </Card>
        ))}
      </div>

      {/* Recent activity */}
      <div className="grid md:grid-cols-2 gap-6">
        <Card variant="elevated" className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-foreground">
              Son Yükləən Resurslar
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 pt-4">
            <div className="space-y-4">
              {recentResources.length === 0 ? (
                <EmptyState
                  title="Resurs yoxdur"
                  description="Hələ resurs əlavə edilməyib."
                />
              ) : (
                recentResources.map((resource) => (
                  <div
                    key={resource.id}
                    className="flex items-start space-x-3 p-3 rounded-lg hover:bg-accent transition-colors cursor-pointer group"
                  >
                    <div className="h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0 group-hover:scale-110 transition-transform bg-surface-muted text-muted-foreground">
                      {getResourceIcon(resource.resourceType)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-foreground truncate">{resource.title}</h3>
                      <p className="text-xs text-muted-foreground">
                        {resource.resourceType} ·
                        {resource.createdAt.toLocaleDateString("az-AZ")}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card variant="elevated" className="overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-semibold text-foreground">
              Sistem Statistikaları
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 pt-4">
            <div className="h-64 rounded-lg border border-input bg-surface-muted flex items-center justify-center text-sm text-muted-foreground">
              Ümumi {resourceCount} resurs, {userCount} istifadəçi
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function getResourceIcon(type: string): React.ReactNode {
  switch (type) {
    case "BOOK": return "📚"
    case "PDF": return "📄"
    case "VIDEO": return "🎥"
    case "TEST": return "📝"
    case "ARTICLE": return "📰"
    default: return "📎"
  }
}
