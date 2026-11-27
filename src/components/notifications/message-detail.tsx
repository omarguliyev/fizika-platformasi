"use client"

import Link from "next/link"
import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { MessageBody } from "@/components/messages/message-body"
import { notifyNotificationsChanged } from "@/lib/notification-client"

type MessageDetailItem = {
  id: string
  title: string
  body: string
  type: "individual" | "announcement"
  createdAt: string
  isRead: boolean
  readAt: string | null
}

type DetailResponse = {
  data?: MessageDetailItem
  unreadCount?: number | null
  error?: string
}

type MessageDetailProps = {
  notificationId: string
  returnTo: string
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("az-AZ", {
    dateStyle: "long",
    timeStyle: "short",
  })
}

export function MessageDetail({
  notificationId,
  returnTo,
}: MessageDetailProps) {
  const router = useRouter()
  const [message, setMessage] = useState<MessageDetailItem | null>(null)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState("")

  const loadMessage = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const response = await fetch(`/api/notifications/${notificationId}`, {
        cache: "no-store",
      })
      const result = (await response.json()) as DetailResponse
      if (!response.ok || !result.data) {
        throw new Error(result.error ?? "Mesajı yükləmək olmadı.")
      }
      setMessage(result.data)
      notifyNotificationsChanged(
        typeof result.unreadCount === "number" ? result.unreadCount : undefined,
      )
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Mesajı yükləmək olmadı.",
      )
    } finally {
      setLoading(false)
    }
  }, [notificationId])

  useEffect(() => {
    // Load the message on navigation; the API verifies recipient access and persists its read state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMessage()
  }, [loadMessage])

  async function markUnread() {
    setUpdating(true)
    setError("")
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notificationId, isRead: false }),
      })
      const result = (await response.json()) as DetailResponse
      if (!response.ok) {
        throw new Error(result.error ?? "Mesajı oxunmamış etmək olmadı.")
      }
      notifyNotificationsChanged(
        typeof result.unreadCount === "number" ? result.unreadCount : undefined,
      )
      router.push(returnTo)
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Mesajı oxunmamış etmək olmadı.",
      )
    } finally {
      setUpdating(false)
    }
  }

  return (
    <main className="container mx-auto max-w-5xl px-4 py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={returnTo}
          className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
        >
          <span aria-hidden="true">←</span> Gələnlərə qayıt
        </Link>
        {message && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={updating || !message.isRead}
            onClick={() => void markUnread()}
          >
            {updating ? "Yenilənir..." : "Oxunmamış et"}
          </Button>
        )}
      </div>

      {error && (
        <div role="alert" className="mb-5 rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          {error}
          {error.includes("İcazə") && (
            <Link href="/login" className="ml-2 font-semibold underline">
              Daxil ol
            </Link>
          )}
        </div>
      )}

      {loading ? (
        <div role="status" className="rounded-xl border border-input bg-surface px-6 py-16 text-center text-sm text-muted-foreground">
          Mesaj açılır...
        </div>
      ) : message ? (
        <article className="overflow-hidden rounded-xl border border-input bg-surface shadow-sm">
          <header className="border-b border-input px-5 py-6 sm:px-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={message.type === "announcement" ? "info" : "outline"}>
                {message.type === "announcement" ? "Ümumi elan" : "Fərdi mesaj"}
              </Badge>
              <Badge variant={message.isRead ? "outline" : "destructive"}>
                {message.isRead ? "Oxunub" : "Oxunmayıb"}
              </Badge>
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {message.title}
            </h1>
            <div className="mt-4 flex flex-col gap-1 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <p>
                <span className="font-medium text-foreground">Göndərən:</span>{" "}
                Fizika Platforması
              </p>
              <time dateTime={message.createdAt}>{formatDate(message.createdAt)}</time>
            </div>
          </header>
          <div className="mx-auto max-w-3xl px-5 py-8 text-foreground sm:px-8 sm:py-10">
            <MessageBody content={message.body} notificationId={message.id} />
          </div>
          <footer className="border-t border-input px-5 py-4 sm:px-8">
            <Link
              href={returnTo}
              className="text-sm font-medium text-accent hover:underline"
            >
              Gələnlərə qayıt
            </Link>
          </footer>
        </article>
      ) : (
        <div className="rounded-xl border border-input bg-surface px-6 py-12 text-center">
          <p className="text-sm text-muted-foreground">Mesaj mövcud deyil və ya sizə ünvanlanmayıb.</p>
          <Link href={returnTo} className="mt-4 inline-block text-sm font-medium text-accent hover:underline">
            Gələnlərə qayıt
          </Link>
        </div>
      )}
    </main>
  )
}
