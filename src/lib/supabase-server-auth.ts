import { createClient } from "@/utils/supabase/server"
import { cookies } from "next/headers"
import type { SupabaseClient } from "@supabase/supabase-js"

function isMissingAuthSession(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    error.name === "AuthSessionMissingError"
  )
}

export async function getServerAuthContext(supabaseClient?: SupabaseClient) {
  const supabase = supabaseClient ?? createClient(await cookies())
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    return {
      user: null,
      profile: null,
      authError: isMissingAuthSession(error) ? null : error,
      profileError: null,
    }
  }

  if (user.banned_until && Date.parse(user.banned_until) > Date.now()) {
    return {
      user: null,
      profile: null,
      authError: null,
      profileError: null,
    }
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, username, display_name, avatar_url, level, role, xp")
    .eq("id", user.id)
    .maybeSingle()

  return {
    user,
    profile,
    authError: null,
    profileError,
  }
}

export async function getServerSession() {
  const { user, authError } = await getServerAuthContext()
  return { user, error: authError }
}

export async function getServerProfile() {
  const { profile, authError, profileError } = await getServerAuthContext()
  return {
    profile,
    error: authError ?? profileError,
    errorSource: authError ? "auth" as const : "profile" as const,
  }
}

export async function requireAuth() {
  const { user, error } = await getServerSession()
  if (error && (!error.status || error.status >= 500)) {
    throw new Error("Supabase session validation failed", { cause: error })
  }
  if (!user) {
    throw new Error("UNAUTHENTICATED")
  }
  return user
}

export async function requireAdmin() {
  const { profile, error, errorSource } = await getServerProfile()
  if (
    error &&
    (
      errorSource !== "auth" ||
      !("status" in error) ||
      !error.status ||
      error.status >= 500
    )
  ) {
    throw new Error("Supabase profile validation failed", { cause: error })
  }
  if (!profile || profile.role !== "admin") {
    throw new Error("UNAUTHORIZED")
  }
  return profile
}
