"use client"

import { useCallback, useEffect, useState } from "react"
import { cn } from "@/lib/cn"
import { createClient } from "@/utils/supabase/client"
import { NotificationDropdown } from "./notification-dropdown"

const BELL_ICON = (
  <svg
    className="h-5 w-5 shrink-0"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
)

function compactCount(n: number): string {
  if (n > 99) return "99+"
  return String(n)
}

interface BellProps {
  className?: string
}

export function NotificationBell({ className }: BellProps) {
  const [unreadCount, setUnreadCount] = useState<number | null>(null)
  const [open, setOpen] = useState(false)

  const fetchUnreadCount = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications/unread-count")
      if (response.ok) {
        const result = await response.json()
        setUnreadCount(typeof result.unreadCount === "number" ? result.unreadCount : 0)
      } else {
        if (response.status === 401) {
          setUnreadCount(null)
          return
        }
        const result = await response.json().catch(() => null)
        console.error(
          "Failed to fetch unread notification count:",
          response.status,
          result?.error ?? "Naməlum xəta",
        )
      }
    } catch (error) {
      console.error("Failed to fetch unread notification count:", error)
    }
  }, [])

  useEffect(() => {
    let unsubscribe = () => {}
    const handleNotificationUpdate = (event: Event) => {
      const unreadCount = (event as CustomEvent<{ unreadCount?: unknown }>).detail
        ?.unreadCount
      if (typeof unreadCount === "number") setUnreadCount(unreadCount)
      else void fetchUnreadCount()
    }
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void fetchUnreadCount()
    }

    const initialLoad = setTimeout(() => void fetchUnreadCount(), 0)
    window.addEventListener("fizika:notifications-updated", handleNotificationUpdate)
    window.addEventListener("focus", handleVisibility)
    document.addEventListener("visibilitychange", handleVisibility)

    try {
      const supabase = createClient()
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
        if (event === "SIGNED_OUT") setUnreadCount(null)
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          setTimeout(() => void fetchUnreadCount(), 0)
        }
      })
      unsubscribe = () => subscription.unsubscribe()
    } catch (error) {
      console.error("Failed to subscribe to notification auth changes:", error)
    }

    return () => {
      clearTimeout(initialLoad)
      unsubscribe()
      window.removeEventListener("fizika:notifications-updated", handleNotificationUpdate)
      window.removeEventListener("focus", handleVisibility)
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [fetchUnreadCount])

  const badgeValue = unreadCount
  const hasUnread = typeof badgeValue === "number" && badgeValue > 0

  return (
    <div className={cn("relative inline-flex shrink-0", className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Bildirişlər"
        title="Bildirişlər"
        aria-haspopup="true"
        aria-expanded={open}
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-md p-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          hasUnread
            ? "text-accent"
            : "text-muted-foreground hover:bg-accent/10 hover:text-accent",
        )}
      >
        <span className="sr-only">
          Bildirişlər {hasUnread ? `${compactCount(badgeValue)} oxunmamış` : ""}
        </span>
        {BELL_ICON}
        {hasUnread && (
          <span
            className={cn(
              "absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-destructive-foreground ring-2 ring-background",
            )}
            aria-hidden="true"
          >
            {compactCount(badgeValue)}
          </span>
        )}
      </button>

      {open && (
        <NotificationDropdown onClose={() => setOpen(false)} onRefresh={fetchUnreadCount} />
      )}
    </div>
  )
}
