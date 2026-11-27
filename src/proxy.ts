import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/middleware"
import { withTimeout } from "@/lib/auth"

// How long to wait for Supabase auth in middleware before degrading.
const AUTH_TIMEOUT_MS = 10_000

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (pathname === "/admin/login") {
    return NextResponse.next()
  }

  const { supabase, supabaseResponse } = createClient(request)
  let user: { id: string; banned_until?: string | null } | null = null
  let userError: unknown = null
  try {
    ;({ data: { user }, error: userError } = await withTimeout(
      supabase.auth.getUser(),
      AUTH_TIMEOUT_MS,
    ))
  } catch (err) {
    // Supabase is unreachable or slow — degrade by redirecting to login
    // instead of crashing the middleware (which can leak to the browser).
    userError = err
    user = null
  }
  if (userError && !((userError as { code?: string })?.code === "TIMEOUT")) {
    // Non-timeout Supabase errors are logged but don't crash middleware —
    // a null user simply falls through to the redirect-to-login logic below.
    console.error("Supabase session validation failed:", userError)
  }

  const isAdminRoute = pathname.startsWith("/admin")
  if (
    user?.banned_until &&
    Date.parse(user.banned_until) > Date.now()
  ) {
    const loginPath = isAdminRoute ? "/admin/login" : "/login"
    const loginUrl = new URL(loginPath, request.url)
    loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`)
    const redirectResponse = NextResponse.redirect(loginUrl)
    for (const cookie of supabaseResponse.cookies.getAll()) {
      redirectResponse.cookies.set(cookie)
    }
    return redirectResponse
  }

  let role: string | null = null
  if (user) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle()
    if (profileError) {
      console.error("Supabase profile validation failed:", profileError)
      const errorResponse = NextResponse.json(
        {
          error:
            "Profil yoxlanılmadı. Supabase sxemi və tələb olunan migration-ların tətbiqini yoxlayın.",
        },
        { status: 503 },
      )
      for (const cookie of supabaseResponse.cookies.getAll()) {
        errorResponse.cookies.set(cookie)
      }
      return errorResponse
    }
    role = profile?.role ?? null
  }
  const isAuthorized = isAdminRoute
    ? role === "admin"
    : role === "user" || role === "admin"

  if (isAuthorized) {
    return supabaseResponse
  }

  const loginPath = isAdminRoute ? "/admin/login" : "/login"
  const loginUrl = new URL(loginPath, request.url)
  loginUrl.searchParams.set("callbackUrl", `${pathname}${search}`)
  const redirectResponse = NextResponse.redirect(loginUrl)
  for (const cookie of supabaseResponse.cookies.getAll()) {
    redirectResponse.cookies.set(cookie)
  }
  return redirectResponse
}

export const config = {
  matcher: ["/admin/:path*", "/profile/:path*"],
}
