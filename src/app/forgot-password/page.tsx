"use client"

import { useState } from "react"
import Link from "next/link"
import { BrandLogo } from "@/components/BrandLogo"
import { Input, Label } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/layout/page-shell"
import { resetPassword } from "@/lib/supabase-auth"

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError("")
    setMessage("")

    if (!EMAIL_REGEX.test(email)) {
      setError("Düzgün bir e-poçt ünvanı daxil edin.")
      return
    }

    setLoading(true)
    try {
      // Supabase's resetPasswordForEmail intentionally does not reveal
      // whether the email is registered. Always show a neutral response.
      const { error: resetError } = await resetPassword(email.trim().toLowerCase())
      if (resetError) throw resetError
      setMessage(
        "Əgər bu e-poçt ünvanı sistemdə qeydiyyatdan keçibsə, şifrənin bərpası üçün təlimat göndəriləcək.",
      )
    } catch (reason) {
      console.error("Password reset request failed:", reason)
      const status =
        typeof reason === "object" && reason !== null && "status" in reason
          ? reason.status
          : undefined
      const code =
        typeof reason === "object" && reason !== null && "code" in reason
          ? reason.code
          : undefined
      const message =
        typeof reason === "object" && reason !== null && "message" in reason &&
        typeof reason.message === "string"
          ? reason.message.toLowerCase()
          : ""

      if (status === 429 || code === "over_email_send_rate_limit") {
        setError("Çox sayda bərpa sorğusu göndərilib. Bir az gözləyib yenidən cəhd edin.")
      } else if (message.includes("redirect") || message.includes("url")) {
        setError(
          "Bərpa ünvanı Supabase tərəfindən qəbul edilmədi. Authentication → URL Configuration bölməsində sayt ünvanını və /auth/callback yolunu Redirect URLs siyahısına əlavə edin.",
        )
      } else {
        setError(
          "Bərpa e-poçtu göndərilmədi. Supabase-də Authentication → URL Configuration və SMTP/email provider ayarlarını yoxlayın; xəta detalları brauzer konsolundadır.",
        )
      }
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
                Şifrənizi unutmusunuz?
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                E-poçt ünvanınızı daxil edin. Şifrənizi yeniləmək üçün sizə təlimat göndərəcəyik.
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
            <Label htmlFor="forgot-email">E-poçt ünvanı</Label>
            <Input
              id="forgot-email"
              name="email"
              required
              type="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Gönderilir..." : "Bərpa linki göndər"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Daxil ol səhifəsinə qayıt{" "}
            <Link
              href="/login"
              className="text-accent font-medium hover:text-accent-foreground hover:underline"
            >
              buradan
            </Link>
            .
          </p>
        </form>
      </div>
    </PageShell>
  )
}
