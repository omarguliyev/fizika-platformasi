"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import { cn } from "@/lib/cn"
import { notifyNotificationsChanged } from "@/lib/notification-client"

const TYPE_LABEL: Record<string, string> = {
  individual: "Fərdi mesaj",
  announcement: "Ümumi elan",
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("az-AZ", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

interface NotificationItem {
  id: string
  recipientId: string
  title: string
  preview: string
  type: string
  senderId: string | null
  createdAt: string
  isRead: boolean
  readAt: string | null
  receivedAt: string
}

interface NotificationsResponse {
  data?: NotificationItem[]
  error?: string
}

interface NotificationDropdownProps {
  onClose: () => void
  onRefresh: () => void
}

export function NotificationDropdown({
  onClose,
  onRefresh,
}: NotificationDropdownProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const loadNotifications = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const response = await fetch("/api/notifications?offset=0")
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as
          | NotificationsResponse
          | null
        throw new Error(
          result && typeof result.error === "string"
            ? result.error
            : "Bildirişləri yükləmək olmadı.",
        )
      }
      const result = (await response.json()) as NotificationsResponse
      setNotifications(Array.isArray(result.data) ? result.data : [])
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Bildirişləri yükləmək olmadı."
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadNotifications()
  }, [loadNotifications])

  async function markAllRead() {
    try {
      const response = await fetch("/api/notifications/read-all", {
        method: "POST",
      })
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as
          | { error?: unknown }
          | null
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Bildirişləri oxunmuş etmək olmadı.",
        )
      }
      setNotifications((current) =>
        current.map((n) => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
      )
      notifyNotificationsChanged(0)
      void onRefresh()
    } catch (markError) {
      setError(
        markError instanceof Error
          ? markError.message
          : "Bildirişləri oxunmuş etmək olmadı.",
      )
    }
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length

  return (
    <Card
      className="fixed top-12 right-0 z-50 w-80 rounded-lg border border-input bg-surface shadow-lg animate-in fade-in zoom-in duration-200"
    >
      <div className="p-4 border-b border-input">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">Bildirişlər</h3>
          {unreadCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={markAllRead}
              disabled={loading}
            >
              Hamısını oxunmuş et
            </Button>
          )}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {notifications.length} bildiriş ·
          {unreadCount > 0 ? `${unreadCount} oxunmamış` : "Bütünü oxunmuş"}
        </p>
      </div>

      <div className="p-2 max-h-[400px] overflow-y-auto">
        {error ? (
          <div role="alert" className="px-3 py-4 text-sm text-destructive">
            {error}
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center justify-center py-8 text-sm text-muted-foreground">
            Yüklənir...
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-sm text-muted-foreground">
            Heç bir bildiriş yoxdur.
          </div>
        ) : (
          <>
            {notifications.map((notification) => (
              <Link
                href={`/notifications/${notification.id}`}
                onClick={onClose}
                key={notification.id}
                className={`block rounded-md border-b border-input p-3 text-left transition-colors hover:bg-surface-muted ${
                  !notification.isRead ? "bg-accent/50 border-primary/40" : "bg-background"
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className={cn("text-sm font-semibold", !notification.isRead ? "text-foreground" : "text-muted-foreground")}>
                      {notification.title}
                    </h4>
                    <Badge variant={!notification.isRead ? "secondary" : "outline"}>
                      {!notification.isRead ? "Yeni" : TYPE_LABEL[notification.type] || notification.type}
                    </Badge>
                  </div>
                  <p className={cn(
                    "text-sm text-muted-foreground",
                    "line-clamp-2",
                  )}>
                    {notification.preview}
                  </p>
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {formatDate(notification.createdAt)}
                  </p>
                  <span className="text-xs font-medium text-accent">
                    Tam mesajı oxu
                  </span>
                </div>
              </Link>
            ))}
          </>
        )}
      </div>

      <div className="p-3 border-t border-input bg-surface">
        <Link
          href="/notifications"
          onClick={onClose}
          className="block w-full text-sm font-medium text-accent text-center hover:bg-surface-muted rounded-md px-3 py-2"
        >
          Bütün bildirişlərə bax
        </Link>
      </div>
    </Card>
  )
}
