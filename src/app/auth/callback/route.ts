import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/utils/supabase/server"

function loginUrl(request: NextRequest, error?: string) {
  const url = new URL("/login", request.url)
  if (error) {
    url.searchParams.set("error", error)
  }
  return url
}

function homeUrl(request: NextRequest, message?: string) {
  const url = new URL("/", request.url)
  if (message) {
    url.searchParams.set("message", message)
  }
  return url
}

// After a successful sign-in, admins go to the admin panel; everyone else goes home.
async function postSignInUrl(request: NextRequest, message?: string) {
  const supabase = createClient(await cookies())
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return homeUrl(request, message)
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle()
  const base = profile?.role === "admin" ? "/admin" : "/"
  const url = new URL(base, request.url)
  if (message) {
    url.searchParams.set("message", message)
  }
  return url
}

function resetPasswordUrl(request: NextRequest, valid: boolean) {
  const url = new URL("/reset-password", request.url)
  if (valid) {
    url.searchParams.set("recovery", "1")
  } else {
    url.searchParams.set("error", "invalid_link")
  }
  return url
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl

  const code = searchParams.get("code")
  const tokenHash = searchParams.get("token_hash")
  const type = searchParams.get("type")
  const supabase = createClient(await cookies())

  // Email confirmation / magic link / OAuth via OTP verification
  if (tokenHash && type) {
    const validTypes = ["email", "recovery", "magiclink", "oauth", "change"]
    if (!validTypes.includes(type)) {
      return NextResponse.redirect(loginUrl(request, "unsupported_callback_type"))
    }

    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    if (error) {
      console.error(`Auth callback (${type}) failed:`, error)
      return NextResponse.redirect(loginUrl(request, "auth_callback_failed"))
    }

    switch (type) {
      case "email":
        return NextResponse.redirect(
          await postSignInUrl(
            request,
            "Hesabınız uğurla təsdiq olundu. Daxil ola bilərsiniz.",
          ),
        )
      case "recovery":
        return NextResponse.redirect(resetPasswordUrl(request, true))
      case "magiclink":
      case "oauth":
      case "change":
        return NextResponse.redirect(
          await postSignInUrl(request, "Uğurla daxil oldunuz."),
        )
      default:
        return NextResponse.redirect(loginUrl(request))
    }
  }

  // Code exchange (e.g. PKCE flows)
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      console.error("Auth callback code exchange failed:", error)
      return NextResponse.redirect(loginUrl(request, "auth_callback_failed"))
    }
    return NextResponse.redirect(await postSignInUrl(request, "Uğurla daxil oldunuz."))
  }

  console.error("Auth callback did not contain a valid token or code.")
  return NextResponse.redirect(loginUrl(request, "invalid_auth_callback"))
}
