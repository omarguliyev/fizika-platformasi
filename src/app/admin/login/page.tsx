"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { BrandLogo } from "@/components/BrandLogo"
import { Input, Label } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/layout/page-shell"
import {
  getCurrentProfile,
  signIn as signInWithSupabase,
} from "@/lib/supabase-auth"
import { PasswordInput } from "@/components/auth/password-input"

export default function AdminLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  const navigateTo = (callbackUrlParam: string | null, fallback = "/admin") => {
    const destination =
      callbackUrlParam?.startsWith("/") &&
      !callbackUrlParam.startsWith("//") &&
      !callbackUrlParam.includes("\\")
        ? callbackUrlParam
        : fallback
    window.location.assign(destination)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError("")
    setLoading(true)
    try {
      const normalizedEmail = email.trim().toLowerCase()
      const { data, error: supabaseError } = await signInWithSupabase({
        email: normalizedEmail,
        password,
      })
      if (supabaseError?.code === "email_not_confirmed") {
        setError("Daxil olmadan əvvəl e-poçt ünvanınızı təsdiqləyin.")
        return
      }
      if (supabaseError) {
        setError("E-poçt və ya şifrə yanlışdır.")
        return
      }
      if (!data.session || !data.user) {
        setError("Daxil olmaq tamamlanmadı. Yenidən cəhd edin.")
        return
      }

      const { user, profile, error: profileError } = await getCurrentProfile()
      if (!user || user.id !== data.user.id) {
        setError(
          "Hesab profilini yoxlamaq mümkün olmadı. Zəhmət olmasa, platforma administratoruna Supabase migration-larını yoxlamağı bildirin.",
        )
        return
      }
      if (profileError || !profile) {
        console.error("Signed-in user profile is unavailable:", profileError)
        navigateTo(
          new URLSearchParams(window.location.search).get("callbackUrl"),
          "/problems",
        )
        return
      }
      if (profile.role !== "admin") {
        setError("Bu səhifəyə girişi yalnız administratorlara verilmişdir.")
        return
      }
      navigateTo(
        new URLSearchParams(window.location.search).get("callbackUrl"),
        "/admin",
      )
      return
    } catch {
      setError("Daxil olmaq mümkün olmadı. Bir az sonra yenidən cəhd edin.")
    } finally {
      setLoading(false)
    }
  }

  const handleSignupClick = (event: React.MouseEvent) => {
    const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl")
    if (callbackUrl) {
      event.preventDefault()
      router.push(`/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`)
    }
  }

  return (
    <PageShell className="bg-surface">
      <div className="flex min-h-screen items-center justify-center px-4">
        <form onSubmit={submit} className="w-full max-w-md space-y-6 rounded-xl border border-input bg-surface p-8 shadow-md">
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandLogo showName imageClassName="h-10 w-10" />
            <div>
              <h1 className="text-2xl font-bold text-foreground">Administrator girişi</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Administrator hesabınızla daxil olun.
              </p>
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}

          <div className="space-y-4">
            <Label htmlFor="admin-login-email">E-poçt</Label>
            <Input
              id="admin-login-email"
              name="email"
              required
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
            />
            <Label htmlFor="admin-login-password">Şifrə</Label>
            <PasswordInput
              id="admin-login-password"
              name="password"
              label=" "
              placeholder="••••••••"
              value={password}
              onChange={(value) => setPassword(value)}
              required
              showToggle
              autoComplete="current-password"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Daxil olunur..." : "Daxil ol"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Platformanın baş səhifəsinə qayıtmaq istəyirsinizsə,{" "}
            <Link
              href="/login"
              onClick={handleSignupClick}
              className="text-accent font-medium hover:text-accent-foreground hover:underline"
            >
              istifadəçi girişi
            </Link>
            .
          </p>
        </form>
      </div>
    </PageShell>
  )
}
