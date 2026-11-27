"use client"

import { signOut } from "@/lib/supabase-auth"
import { useRouter } from "next/navigation"
import { useState } from "react"

interface LogoutButtonProps {
  className?: string
}

export async function signOutEverywhere() {
  const { error: supabaseError } = await signOut()
  if (supabaseError) {
    throw new Error("Çıxış tamamlanmadı. Yenidən cəhd edin.")
  }
}

export function LogoutButton({ className }: LogoutButtonProps) {
  const router = useRouter()
  const [error, setError] = useState("")
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    if (loggingOut) return
    setError("")
    setLoggingOut(true)
    try {
      await signOutEverywhere()
      router.replace("/")
      router.refresh()
    } catch {
      setError("Çıxış tamamlanmadı. Yenidən cəhd edin.")
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        className={className ?? "hover:text-foreground transition-colors"}
      >
        {loggingOut ? "Çıxış edilir..." : "Çıxış"}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  )
}
