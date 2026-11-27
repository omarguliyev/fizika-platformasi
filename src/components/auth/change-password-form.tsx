"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/input"
import { PasswordInput } from "@/components/auth/password-input"
import { changePassword } from "@/lib/supabase-auth"

export function ChangePasswordForm() {
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError("")
    setMessage("")

    if (newPassword !== confirmPassword) {
      setError("Yeni şifrələr uyğun gəlmir.")
      return
    }
    if (newPassword.length < 8) {
      setError("Yeni şifrə ən azı 8 simvoldan ibarət olmalıdır.")
      return
    }

    setLoading(true)
    try {
      const { error: changeError } = await changePassword({
        currentPassword,
        newPassword,
      })
      if (changeError) {
        setError(changeError.message || "Şifrəni dəyişmək mümkün olmadı.")
        return
      }
      setMessage("Şifrəniz uğurla dəyişdirildi.")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch {
      setError("Şifrəni dəyişmək mümkün olmadı. Bir az sonra yenidən cəhd edin.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="change-current-password">Cari şifrə</Label>
        <PasswordInput
          id="change-current-password"
          name="current-password"
          label=" "
          placeholder="••••••••"
          value={currentPassword}
          onChange={(value) => setCurrentPassword(value)}
          required
          minLength={8}
          showToggle
          autoComplete="current-password"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="change-new-password">Yeni şifrə</Label>
        <PasswordInput
          id="change-new-password"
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
      </div>

      <div className="space-y-2">
        <Label htmlFor="change-confirm-password">Yeni şifrəni təsdiqləyin</Label>
        <PasswordInput
          id="change-confirm-password"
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

      <Button type="submit" disabled={loading} className="w-auto">
        {loading ? "Dəyişdirilir..." : "Şifrəni dəyişdir"}
      </Button>
    </form>
  )
}
