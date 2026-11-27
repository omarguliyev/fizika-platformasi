"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"

export function UsernameForm({ username }: { username: string | null }) {
  const router = useRouter()
  const [value, setValue] = useState(username ?? "")
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")
  const [loading, setLoading] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setMessage("")

    const nextUsername = value.trim()
    if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(nextUsername)) {
      setError("İstifadəçi adı 3-32 simvol olmalı və yalnız hərf, rəqəm, _ və ya - içərməlidir.")
      return
    }
    if (nextUsername === username) {
      setMessage("İstifadəçi adınız dəyişməyib.")
      return
    }

    setLoading(true)
    try {
      const response = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: nextUsername }),
      })
      const result = (await response.json()) as {
        error?: string
        username?: string
      }

      if (!response.ok) {
        setError(result.error ?? "İstifadəçi adını dəyişmək mümkün olmadı.")
        return
      }

      setValue(result.username ?? nextUsername)
      setMessage("İstifadəçi adınız uğurla dəyişdirildi.")
      router.refresh()
    } catch {
      setError("İstifadəçi adını dəyişmək mümkün olmadı. Bir az sonra yenidən cəhd edin.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-2">
        <Label htmlFor="profile-username">İstifadəçi adı</Label>
        <Input
          id="profile-username"
          name="username"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          autoComplete="username"
          minLength={3}
          maxLength={32}
          required
          disabled={loading}
        />
        <p className="text-xs text-muted-foreground">
          3-32 simvol; hərf, rəqəm, alt xətt (_) və defis (-) istifadə edin.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-accent">
          {message}
        </p>
      )}
      <Button type="submit" disabled={loading} className="w-auto">
        {loading ? "Yadda saxlanılır..." : "İstifadəçi adını dəyiş"}
      </Button>
    </form>
  )
}
