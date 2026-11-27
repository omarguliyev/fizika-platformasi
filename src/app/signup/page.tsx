"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { BrandLogo } from "@/components/BrandLogo"
import { Input, Label } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/layout/page-shell"
import { getCurrentProfile, signUp } from "@/lib/supabase-auth"
import { createClient } from "@/utils/supabase/client"
import { PasswordInput } from "@/components/auth/password-input"

export default function SignupPage() {
  const router = useRouter()
  const [form, setForm] = useState({
    username: "",
    email: "",
    password: "",
    confirmPassword: "",
  })
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (submitted) return
    setError("")
    setMessage("")
    if (form.password !== form.confirmPassword) {
      setError("Şifrələr uyğun gəlmir.")
      return
    }
    if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(form.username)) {
      setError("İstifadəçi adı 3-32 simvol olmalıdır.")
      return
    }
    if (!form.email || !form.email.includes("@") || form.password.length < 8) {
      setError(
        "E-poçt düzgün olmalı və şifrə ən azı 8 simvoldan ibarət olmalıdır.",
      )
      return
    }
    setLoading(true)
    setSubmitted(true)
    try {
      const normalizedUsername = form.username.trim()
      const normalizedEmail = form.email.trim().toLowerCase()

      // Check username availability in public.profiles first
      try {
        const supabase = createClient()
        const { data: existingProfile } = await supabase
          .from("profiles")
          .select("id")
          .ilike("username", normalizedUsername)
          .maybeSingle()

        if (existingProfile) {
          setError("Bu istifadəçi adı artıq istifadə olunur. Zəhmət olmasa başqa istifadəçi adı seçin.")
          setLoading(false)
          setSubmitted(false)
          return
        }
      } catch (err) {
        console.warn("Pre-check username warning:", err)
      }

      const { data, error } = await signUp({
        email: normalizedEmail,
        password: form.password,
        username: normalizedUsername,
        displayName: normalizedUsername,
      })

      if (error) {
        console.error("Signup error:", error)
        const msg = (error.message || "").toLowerCase()
        if (
          error.code === "over_email_send_rate_limit" ||
          msg.includes("rate limit") ||
          msg.includes("rate_limit")
        ) {
          setError(
            "E-poçt göndərmə limiti aşıldı. Zəhmət olmasa bir qədər sonra yenidən cəhd edin və ya mövcud hesabınızla daxil olun."
          )
        } else if (
          error.code === "user_already_exists" ||
          msg.includes("already registered") ||
          msg.includes("already exists")
        ) {
          setError("Bu e-poçt ünvanı ilə artıq qeydiyyatdan keçilib. Giriş səhifəsindən daxil ola bilərsiniz.")
        } else if (msg.includes("username") || msg.includes("duplicate key")) {
          setError("Bu istifadəçi adı artıq istifadə olunur. Başqa istifadəçi adı seçin.")
        } else if (msg.includes("password")) {
          setError("Şifrə tələblərə cavab vermir. Ən azı 8 simvol daxil edin.")
        } else if (msg.includes("email")) {
          setError("E-poçt ünvanı düzgün deyil.")
        } else {
          setError(error.message || "Qeydiyyat mümkün olmadı. Məlumatları yoxlayıb yenidən cəhd edin.")
        }
        setSubmitted(false)
        return
      }

      if (!data.user) {
        setError("Qeydiyyat tamamlanmadı. Bir az sonra yenidən cəhd edin.")
        setSubmitted(false)
        return
      }
      if (data.user.identities && data.user.identities.length === 0) {
        setError("Bu e-poçt ünvanı ilə artıq qeydiyyatdan keçilib. Giriş səhifəsindən daxil ola bilərsiniz.")
        setSubmitted(false)
        return
      }

      if (!data.session) {
        setMessage(
          "Hesab yaradıldı. Daxil olmaq üçün e-poçt ünvanınıza göndərilən təsdiq linkini açın, sonra giriş səhifəsindən daxil olun.",
        )
        return
      }

      const { profile, error: profileError } = await getCurrentProfile()
      if (profileError || !profile) {
        console.warn("Newly signed-up user profile lookup warning:", profileError)
      }

      const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl")
      if (
        callbackUrl?.startsWith("/") &&
        !callbackUrl.startsWith("//") &&
        !callbackUrl.includes("\\")
      ) {
        window.location.assign(callbackUrl)
      } else if (profile?.role === "admin") {
        router.replace("/admin")
      } else {
        router.replace("/")
      }
    } catch {
      setError("Serverə qoşulmaq mümkün olmadı. Yenidən cəhd edin.")
    } finally {
      setLoading(false)
    }
  }

  const handleLoginClick = (event: React.MouseEvent) => {
    const callbackUrl = new URLSearchParams(window.location.search).get("callbackUrl")
    if (callbackUrl) {
      event.preventDefault()
      router.push(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)
    }
  }

  return (
    <PageShell className="bg-background">
      <div className="flex min-h-screen items-center justify-center px-4">
        <form onSubmit={submit} className="w-full max-w-md space-y-6 rounded-xl border border-input bg-surface p-8 shadow-md">
          <div className="flex flex-col items-center gap-3 text-center">
            <BrandLogo showName imageClassName="h-10 w-10" />
            <div>
              <h1 className="text-2xl font-bold text-foreground">Qeydiyyatdan keç</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Fizika Platformasında hesab yaradın.
              </p>
            </div>
          </div>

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

          <div className="space-y-4">
            <Label htmlFor="signup-username">İstifadəçi adı</Label>
            <Input
              id="signup-username"
              name="username"
              required
              minLength={3}
              maxLength={32}
              placeholder="istifadeci_adi"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              autoComplete="username"
            />
            <Label htmlFor="signup-email">E-poçt</Label>
            <Input
              id="signup-email"
              name="email"
              required
              type="email"
              placeholder="name@example.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              autoComplete="email"
            />
            <Label htmlFor="signup-password">Şifrə</Label>
            <PasswordInput
              id="signup-password"
              name="new-password"
              label=" "
              placeholder="••••••••"
              value={form.password}
              onChange={(value) => setForm({ ...form, password: value })}
              required
              minLength={8}
              showToggle
              autoComplete="new-password"
            />
            <Label htmlFor="signup-confirm-password">Şifrəni təsdiqləyin</Label>
            <PasswordInput
              id="signup-confirm-password"
              name="confirm-password"
              label=" "
              placeholder="••••••••"
              value={form.confirmPassword}
              onChange={(value) => setForm({ ...form, confirmPassword: value })}
              required
              minLength={8}
              showToggle
              autoComplete="new-password"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Yaradılır..." : "Qeydiyyatdan keç"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Artıq hesabınız var?{" "}
            <Link
              href="/login"
              onClick={handleLoginClick}
              className="text-accent font-medium hover:text-accent-foreground hover:underline"
            >
              Daxil olun
            </Link>
          </p>
        </form>
      </div>
    </PageShell>
  )
}
