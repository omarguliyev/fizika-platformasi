"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { BrandLogo } from "@/components/BrandLogo"
import { Label } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/layout/page-shell"
import { createClient } from "@/utils/supabase/client"
import { PasswordInput } from "@/components/auth/password-input"

export default function ResetPasswordPage() {
  const supabase = useMemo(() => createClient(), [])
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)
  const [checked, setChecked] = useState(false)

  useEffect(() => {
    let cancelled = false

    const checkRecoverySession = async () => {
      const searchParams = new URLSearchParams(window.location.search)
      if (searchParams.get("error") === "invalid_link") {
        setError("Bərpa linki etibarsız və ya muddatı bitib.")
        setChecked(true)
        window.history.replaceState({}, document.title, window.location.pathname)
        return
      }

      if (searchParams.get("recovery") === "1") {
        const { data, error: userError } = await supabase.auth.getUser()
        if (cancelled) return
        if (userError || !data.user) {
          setError("Bərpa linki etibarsız və ya muddatı bitib.")
        } else {
          setReady(true)
        }
        setChecked(true)
        window.history.replaceState({}, document.title, window.location.pathname)
        return
      }

      const params = new URLSearchParams(window.location.hash.slice(1))
      const accessToken = params.get("access_token")
      const refreshToken = params.get("refresh_token")
      const errorParam = params.get("error")

      if (errorParam) {
        window.history.replaceState({}, document.title, window.location.pathname)
        setError("Bərpa linki etibarsız və ya muddatı bitib.")
        setChecked(true)
        return
      }

      if (accessToken && refreshToken) {
        const { error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        })
        if (cancelled) return
        if (sessionError) {
          setError("Bərpa linki etibarsız və ya muddatı bitib.")
        } else {
          setReady(true)
        }
      }
      if (!cancelled) setChecked(true)
    }

    void checkRecoverySession()
    return () => {
      cancelled = true
    }
  }, [supabase])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError("")
    setMessage("")

    if (newPassword !== confirmPassword) {
      setError("Şifrələr uyğun gəlmir.")
      return
    }
    if (newPassword.length < 8) {
      setError("Şifrə ən azı 8 simvoldan ibarət olmalıdır.")
      return
    }

    setLoading(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      })
      if (updateError) {
        setError("Bərpa linki etibarsız və ya artıq istifadə edilmişdir.")
        return
      }
      setMessage(
        "Şifrəniz uğurla yeniləndi. İndi yeni şifrənizlə daxil ola bilərsiniz.",
      )
    } catch (reason) {
      console.error("Password reset failed:", reason)
      setError("Şifrəni yeniləmək mümkün olmadı. Bir az sonra yenidən cəhd edin.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <PageShell className="bg-background">
      <div className="flex min-h-screen items-center justify-center px-4">
        <form onSubmit={submit} className="w-full max-w-md space-y-6 rounded-xl border border-input bg-background p-8 shadow-lg">
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandLogo showName imageClassName="h-10 w-10" />
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                Yeni şifrə təyin edin
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Yeni şifrənizi daxil edin və təsdiqləyin.
              </p>
            </div>
          </div>

          {checked && !ready && !error && !message && (
            <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              Bərpa linki etibarsız və ya muddatı bitib. Xahiş olunur yenidən cəhd edin.
            </p>
          )}

          {error && (
            <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          )}

          {message && (
            <p className="rounded-lg border border-accent/50 bg-accent/10 p-3 text-sm text-accent">
              {message}
            </p>
          )}

          {ready && !message && (
            <div className="space-y-4">
              <Label htmlFor="reset-password">Yeni şifrə</Label>
              <PasswordInput
                id="reset-password"
                name="new-password"
                label=" "
                placeholder="••••••••"
                value={newPassword}
                onChange={(value) => setNewPassword(value)}
                required
                minLength={8}
                showToggle
                autoComplete="new-password"
              />
              <Label htmlFor="reset-confirm-password">Şifrəni təsdiqləyin</Label>
              <PasswordInput
                id="reset-confirm-password"
                name="confirm-password"
                label=" "
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(value) => setConfirmPassword(value)}
                required
                minLength={8}
                showToggle
                autoComplete="new-password"
              />
              <Button type="submit" disabled={loading} className="w-full">
                {loading ? "Yenilenir..." : "Şifrəni yenilə"}
              </Button>
            </div>
          )}

          {message && (
            <p className="text-center text-sm text-muted-foreground">
              Yeni şifrənizlə daxil olmaq üçün{" "}
              <Link
                href="/login"
                className="text-accent font-medium hover:text-accent-foreground hover:underline"
              >
                daxil olun
              </Link>
              .
            </p>
          )}
        </form>
      </div>
    </PageShell>
  )
}
