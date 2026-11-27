import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createServiceClient } from "@/utils/supabase/service"

const PAGE_SIZE = 1000
const DEFAULT_LIMIT = 50
const MAX_LIMIT = 100
const USER_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function getAdminSession() {
  const session = await getAuthSession()
  if (!session?.user?.id) {
    return {
      session: null,
      response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 }),
    }
  }
  if (session.user.role !== "admin") {
    return {
      session: null,
      response: NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 }),
    }
  }
  return { session, response: null }
}

function isAdminAction(value: unknown): value is "ban" | "unban" | "delete" {
  return value === "ban" || value === "unban" || value === "delete"
}

function missingServiceConfiguration() {
  return NextResponse.json(
    { error: "İstifadəçi idarəetməsi üçün serverdə SUPABASE_SERVICE_ROLE_KEY təyin edilməlidir." },
    { status: 503 },
  )
}

export async function GET(request: NextRequest) {
  const { session, response } = await getAdminSession()
  if (response) return response
  if (!session) return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return missingServiceConfiguration()
  }

  const params = request.nextUrl.searchParams
  const limit = Math.min(Math.max(Number(params.get("limit") ?? DEFAULT_LIMIT), 1), MAX_LIMIT)
  const offset = Math.max(Number(params.get("offset") ?? "0"), 0)
  const query = params.get("q")?.trim().toLowerCase() ?? ""

  const supabase = createServiceClient()
  const authUsers = []
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: PAGE_SIZE,
    })
    if (error) {
      console.error("Admin auth user listing failed:", error)
      return NextResponse.json(
        { error: "İstifadəçiləri yükləmək olmadı." },
        { status: 500 },
      )
    }
    authUsers.push(...data.users)
    if (data.users.length < PAGE_SIZE) break
  }
  const authUsersById = new Map(authUsers.map((user) => [user.id, user]))

  let profiles = []
  let profileCount = 0
  if (query) {
    for (let page = 0; ; page += 1) {
      const { data: pageProfiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, username, display_name, level, xp, role, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1)

      if (profilesError) {
        console.error("Admin profile listing failed:", profilesError)
        return NextResponse.json(
          { error: "İstifadəçi profillərini yükləmək olmadı." },
          { status: 500 },
        )
      }

      profiles.push(...(pageProfiles ?? []))
      if (!pageProfiles || pageProfiles.length < PAGE_SIZE) break
    }
  } else {
    const { data: pageProfiles, error: profilesError, count } = await supabase
      .from("profiles")
      .select("id, username, display_name, level, xp, role, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + limit - 1)

    if (profilesError) {
      console.error("Admin profile listing failed:", profilesError)
      return NextResponse.json(
        { error: "İstifadəçi profillərini yükləmək olmadı." },
        { status: 500 },
      )
    }

    profiles = pageProfiles ?? []
    profileCount = count ?? 0
  }

  const searchableProfiles = profiles.flatMap((profile) => {
    const user = authUsersById.get(profile.id)
    if (!user) return []

    const normalizedUser = {
      id: profile.id,
      email: user.email ?? null,
      username: profile.username,
      displayName: profile.display_name,
      level: profile.level,
      xp: profile.xp,
      role: profile.role,
      createdAt: profile.created_at,
      isBanned: Boolean(
        user.banned_until && Date.parse(user.banned_until) > Date.now(),
      ),
      canManage: profile.role !== "admin" && profile.id !== session.user.id,
    }

    return [normalizedUser]
  })

  const filteredProfiles = query
    ? searchableProfiles.filter((user) => {
        const searchableValues = [
          user.username ?? "",
          user.displayName ?? "",
          user.email ?? "",
          user.id,
          user.role,
        ]
        return searchableValues.some((value) =>
          value.toLowerCase().includes(query),
        )
      })
    : searchableProfiles

  return NextResponse.json({
    data: query ? filteredProfiles.slice(offset, offset + limit) : filteredProfiles,
    count: query ? filteredProfiles.length : profileCount,
    hasMore:
      offset + limit <
      (query ? filteredProfiles.length : profileCount),
  })
}

export async function DELETE(request: NextRequest) {
  const { session, response } = await getAdminSession()
  if (response) return response
  if (!session) return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return missingServiceConfiguration()
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !USER_ID_PATTERN.test(body.id) ||
    !("action" in body) ||
    !isAdminAction(body.action)
  ) {
    return NextResponse.json({ error: "İstifadəçi əməliyyatı düzgün deyil." }, { status: 400 })
  }

  const { id, action } = body
  if (id === session.user.id) {
    return NextResponse.json(
      { error: "Öz administrator hesabınızda bu əməliyyatı edə bilməzsiniz." },
      { status: 400 },
    )
  }

  const supabase = createServiceClient()
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", id)
    .maybeSingle()

  if (profileError) {
    console.error("Admin target profile validation failed:", profileError)
    return NextResponse.json(
      { error: "İstifadəçi profili təsdiqlənmədi." },
      { status: 500 },
    )
  }
  if (!profile) {
    return NextResponse.json({ error: "İstifadəçi tapılmadı." }, { status: 404 })
  }
  if (profile.role === "admin") {
    return NextResponse.json(
      { error: "Administrator hesabını bloklamaq və ya silmək olmaz." },
      { status: 403 },
    )
  }

  if (action === "delete") {
    const { error } = await supabase.auth.admin.deleteUser(id)
    if (error) {
      console.error("Admin user deletion failed:", error)
      return NextResponse.json(
        { error: "İstifadəçini silmək olmadı." },
        { status: 500 },
      )
    }
    return NextResponse.json({ success: true, action })
  }

  const { error } = await supabase.auth.admin.updateUserById(id, {
    ban_duration: action === "ban" ? "876000h" : "none",
  })
  if (error) {
    console.error("Admin user ban update failed:", error)
    return NextResponse.json(
      { error: "İstifadəçinin blok statusunu dəyişmək olmadı." },
      { status: 500 },
    )
  }
  return NextResponse.json({
    success: true,
    action,
    isBanned: action === "ban",
  })
}
