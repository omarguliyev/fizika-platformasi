import { getServerAuthContext } from "@/lib/supabase-server-auth"
import type { SupabaseClient } from "@supabase/supabase-js"

// How long to wait for Supabase auth before degrading to a signed-out state.
// Prevents a slow/unreachable Supabase from blocking every page render.
// 3s is enough for slow networks while keeping page renders responsive.
const AUTH_TIMEOUT_MS = 3_000

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          Object.assign(new Error("Lookup timed out"), { code: "TIMEOUT" }),
        ),
      ms,
    )
  })
  // Attach a no-op catch to the underlying request so that when the timeout
  // wins the race, the still-in-flight call can never surface as an
  // unhandled promise rejection once it eventually settles.
  // Use Promise.resolve() to handle thenables (e.g. Supabase query builders)
  // that have .then() but may not have .catch().
  Promise.resolve(promise).catch(() => {})
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

export type AppRole = "user" | "admin"

export type AppSession = {
  user: {
    id: string
    email: string | null
    role: AppRole
    username: string | null
    avatarUrl: string | null
    xp: number
  }
}

export async function getAuthSession(
  supabaseClient?: SupabaseClient,
): Promise<AppSession | null> {
  return getAuthSessionInternal(supabaseClient, false)
}

export async function getAuthSessionOrThrowOnUnavailable(
  supabaseClient?: SupabaseClient,
): Promise<AppSession | null> {
  return getAuthSessionInternal(supabaseClient, true)
}

async function getAuthSessionInternal(
  supabaseClient: SupabaseClient | undefined,
  throwOnUnavailable: boolean,
): Promise<AppSession | null> {
  // Supabase auth (supabase.auth.getUser()) is intermittently slow/unreachable
  // (522 Cloudflare origin timeouts). A single 3s timeout is too fragile, so
  // retry a few times before returning a signed-out result or surfacing the
  // outage to routes that must distinguish it from a genuinely signed-out user.
  let lastErr: unknown = null
  const maxAttempts = 3
  const retryDelayMs = 800

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let ctx: Awaited<ReturnType<typeof getServerAuthContext>>
    try {
      ctx = await withTimeout(
        getServerAuthContext(supabaseClient),
        AUTH_TIMEOUT_MS,
      )
    } catch (err) {
      lastErr = err
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
        continue
      }
      break
    }

    const { user, profile, authError, profileError } = ctx
    if (authError) {
      console.error("Supabase authentication lookup failed:", authError)
      if (throwOnUnavailable && isUnavailableLookupError(authError)) {
        throw new Error("Supabase authentication is temporarily unavailable.", {
          cause: authError,
        })
      }
      return null
    }
    if (profileError) {
      console.error("Supabase profile lookup failed:", profileError)
      if (throwOnUnavailable) {
        throw new Error("Supabase profile lookup is temporarily unavailable.", {
          cause: profileError,
        })
      }
    }
    if (!user) {
      return null
    }

    const role: AppRole = profile?.role === "admin" ? "admin" : "user"

    return {
      user: {
        id: user.id,
        email: user.email ?? null,
        role,
        username:
          profile?.username ??
          (typeof user.user_metadata?.username === "string"
            ? user.user_metadata.username
            : null),
        avatarUrl: profile?.avatar_url ?? null,
        xp: profile?.xp ?? 0,
      },
    }
  }

  console.error(
    "Supabase auth lookup failed after retries:",
    lastErr,
  )
  if (throwOnUnavailable) {
    throw new Error("Supabase authentication lookup timed out.", {
      cause: lastErr,
    })
  }
  return null
}

function isUnavailableLookupError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return true
  }
  return typeof error.status !== "number" || error.status >= 500
}

export async function requireAdminSession(): Promise<AppSession> {
  const session = await getAuthSession()
  if (!session || session.user.role !== "admin") {
    throw new Error("UNAUTHORIZED")
  }
  return session
}

export async function requireUserSession(): Promise<AppSession> {
  const session = await getAuthSession()
  if (!session || session.user.role !== "user") {
    throw new Error("UNAUTHORIZED")
  }
  return session
}
