import { createClient } from "@/utils/supabase/client"

/**
 * Client-side Supabase auth helpers for browser components.
 */

export async function signUp({
  email,
  password,
  username,
  displayName,
}: {
  email: string
  password: string
  username?: string
  displayName?: string
}) {
  const supabase = createClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username: username || "",
        display_name: displayName || "",
      },
    },
  })
  return { data, error }
}

export async function signIn({ email, password }: { email: string; password: string }) {
  const supabase = createClient()
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  return { data, error }
}

export async function getCurrentProfile() {
  const supabase = createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) return { user: null, profile: null, error: userError }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, username, role")
    .eq("id", user.id)
    .maybeSingle()

  return { user, profile, error }
}

export async function signOut() {
  const supabase = createClient()
  const { error } = await supabase.auth.signOut()
  return { error }
}

export async function changePassword({
  currentPassword,
  newPassword,
}: {
  currentPassword: string
  newPassword: string
}) {
  const supabase = createClient()

  // Confirm the user is authenticated and knows their current password.
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    return { error: userError ?? new Error("Aktiv sessiya tapılmadı.") }
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email!,
    password: currentPassword,
  })
  if (signInError) {
    return { error: new Error("Cari şifrə yanlışdır.") }
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  })
  return { error: updateError }
}

export async function resetPassword(email: string) {
  const supabase = createClient()
  const redirectUrl = new URL("/auth/callback", window.location.origin)
  redirectUrl.searchParams.set("next", "/reset-password")
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: redirectUrl.toString(),
  })
  return { data, error }
}
