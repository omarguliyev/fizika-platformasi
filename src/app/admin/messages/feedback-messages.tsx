"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { SectionDescription, SectionHeader, SectionTitle } from "@/components/ui/section"

type FeedbackMessage = {
  id: string
  senderName: string
  message: string
  userId: string | null
  isRead: boolean
  createdAt: string
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("az-AZ", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

async function requestMessages(offset = 0) {
  const response = await fetch(`/api/feedback/admin?offset=${offset}`)
  const result = await response.json()
  if (!response.ok) {
    throw new Error(
      typeof result.error === "string" ? result.error : "Mesajları yükləmək olmadı.",
    )
  }
  return result
}

export default function FeedbackMessages() {
  const [messages, setMessages] = useState<FeedbackMessage[]>([])
  const [count, setCount] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState("")
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const loadMessages = useCallback(async (offset = 0) => {
    if (offset > 0) setLoadingMore(true)

    try {
      const result = await requestMessages(offset)
      const rows = Array.isArray(result.data) ? result.data as FeedbackMessage[] : []
      setError("")
      setMessages((current) => offset > 0 ? [...current, ...rows] : rows)
      setCount(typeof result.count === "number" ? result.count : 0)
      setUnreadCount(typeof result.unreadCount === "number" ? result.unreadCount : 0)
      setHasMore(result.hasMore === true)
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Mesajları yükləmək olmadı.",
      )
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadInitialMessages() {
      try {
        const result = await requestMessages()
        if (!active) return
        const rows = Array.isArray(result.data) ? result.data as FeedbackMessage[] : []
        setMessages(rows)
        setCount(typeof result.count === "number" ? result.count : 0)
        setUnreadCount(typeof result.unreadCount === "number" ? result.unreadCount : 0)
        setHasMore(result.hasMore === true)
      } catch (loadError) {
        if (!active) return
        setError(
          loadError instanceof Error ? loadError.message : "Mesajları yükləmək olmadı.",
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadInitialMessages()
    return () => {
      active = false
    }
  }, [])

  async function toggleRead(message: FeedbackMessage) {
    setUpdatingId(message.id)
    setError("")
    try {
      const response = await fetch("/api/feedback/admin", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: message.id, isRead: !message.isRead }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(
          typeof result.error === "string"
            ? result.error
            : "Mesajın statusunu dəyişmək olmadı.",
        )
      }
      setMessages((current) =>
        current.map((item) =>
          item.id === message.id ? { ...item, isRead: !item.isRead } : item,
        ),
      )
      setUnreadCount((current) =>
        message.isRead ? current + 1 : Math.max(current - 1, 0),
      )
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Mesajın statusunu dəyişmək olmadı.",
      )
    } finally {
      setUpdatingId(null)
    }
  }

  async function deleteMessage(message: FeedbackMessage) {
    if (!window.confirm("Bu istifadəçi mesajını həmişəlik silmək istəyirsiniz?")) {
      return
    }

    setDeletingId(message.id)
    setError("")
    try {
      const response = await fetch("/api/feedback/admin", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: message.id }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(
          typeof result.error === "string" ? result.error : "Mesajı silmək olmadı.",
        )
      }

      setMessages((current) => current.filter((item) => item.id !== message.id))
      setCount((current) => Math.max(current - 1, 0))
      if (!message.isRead) setUnreadCount((current) => Math.max(current - 1, 0))
      setExpandedId((current) => current === message.id ? null : current)
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "Mesajı silmək olmadı.",
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-8">
      <SectionHeader className="text-left">
        <SectionTitle>Rəy və mesajlar</SectionTitle>
        <SectionDescription>
          İstifadəçilərin göndərdiyi təklif və rəyləri burada görə bilərsiniz.
        </SectionDescription>
      </SectionHeader>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{count} mesaj</span>
          <Badge variant="secondary">{unreadCount} oxunmamış</Badge>
        </div>
        <Button variant="outline" onClick={() => void loadMessages()}>
          Yenilə
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-muted-foreground">Mesajlar yüklənir...</p>
      ) : messages.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Hələ heç bir rəy və ya mesaj göndərilməyib.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {messages.map((message) => (
            <Card key={message.id} className={message.isRead ? "" : "border-primary/40"}>
              <CardContent className="space-y-4 p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <button
                    type="button"
                    aria-expanded={expandedId === message.id}
                    onClick={() =>
                      setExpandedId((current) =>
                        current === message.id ? null : message.id,
                      )
                    }
                    className="min-w-0 flex-1 space-y-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold text-foreground">{message.senderName}</h2>
                      {!message.isRead && <Badge>Yeni</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(message.createdAt)}
                      {message.userId ? " · Hesablı istifadəçi" : " · Qonaq"}
                    </p>
                    <span className="block text-sm leading-6 text-muted-foreground line-clamp-2">
                      {message.message}
                    </span>
                    <span className="block text-xs font-medium text-accent">
                      {expandedId === message.id ? "Mesajı gizlət" : "Tam mesajı oxu"}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={updatingId === message.id || deletingId === message.id}
                      onClick={() => void toggleRead(message)}
                    >
                      {updatingId === message.id
                        ? "Yenilənir..."
                        : message.isRead
                          ? "Oxunmamış et"
                          : "Oxunmuş et"}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={deletingId === message.id || updatingId === message.id}
                      onClick={() => void deleteMessage(message)}
                    >
                      {deletingId === message.id ? "Silinir..." : "Sil"}
                    </Button>
                  </div>
                </div>
                {expandedId === message.id && (
                  <p className="whitespace-pre-wrap break-words border-t border-input pt-4 text-sm leading-6 text-foreground">
                    {message.message}
                  </p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {hasMore && (
        <div className="text-center">
          <Button
            variant="outline"
            disabled={loadingMore}
            onClick={() => void loadMessages(messages.length)}
          >
            {loadingMore ? "Yüklənir..." : "Əvvəlki mesajları göstər"}
          </Button>
        </div>
      )}
    </div>
  )
}
