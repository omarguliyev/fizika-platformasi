"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/cn"

const TYPE_LABEL: Record<string, string> = {
  individual: "Fərdi mesaj",
  announcement: "Ümumi elan",
}

type HistoryItem = {
  id: string
  title: string
  preview: string
  type: string
  recipientScope: string | null
  recipientIsRead: boolean | null
  senderId: string
  sentAt: string
  recipientCount: number
  readCount: number
  unreadCount: number
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("az-AZ", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

export default function AdminMessageHistoryPage() {
  const [items, setItems] = useState<HistoryItem[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState("")
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadHistory = useCallback(async (offset = 0) => {
    if (offset > 0) setLoadingMore(true)

    try {
      const response = await fetch(`/api/admin/messages/history?offset=${offset}`)
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Göndərilmiş mesajları yükləmək olmadı.",
        )
      }
      const result = await response.json()
      const rows = Array.isArray(result.data) ? result.data : []
      setError("")
      setItems((current) => (offset > 0 ? [...current, ...rows] : rows))
      setHasMore(result.hasMore === true)
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Göndərilmiş mesajları yükləmək olmadı."
      )
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [])

  async function deleteMessage(item: HistoryItem) {
    const scope = item.type === "announcement"
      ? "bu ümumi elanı bütün istifadəçilərin bildirişlərindən"
      : "bu fərdi mesajı istifadəçinin bildirişlərindən"
    if (!window.confirm(`${scope} həmişəlik silmək istəyirsiniz?`)) return

    setDeletingId(item.id)
    setError("")
    try {
      const response = await fetch("/api/admin/messages", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      })
      const result = await response.json()
      if (!response.ok) {
        throw new Error(
          typeof result.error === "string"
            ? result.error
            : "Mesajı silmək olmadı.",
        )
      }
      setItems((current) => current.filter((message) => message.id !== item.id))
      if (typeof result.warning === "string") setError(result.warning)
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : "Mesajı silmək olmadı.",
      )
    } finally {
      setDeletingId(null)
    }
  }

  // Data fetching in an effect is the standard pattern here; setState happens
  // after async resolution, not synchronously in the effect body.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadHistory()
  }, [loadHistory])

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">Göndərilmiş Mesajlar</h2>
          <p className="text-sm text-muted-foreground">
            Fərdi mesajlar və ümumi elanların göndərilməsini burada görə bilərsiniz.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadHistory()}>
          Yenilə
        </Button>
      </div>

      {error && (
        <div className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center text-sm text-muted-foreground">
          Yüklənir...
        </div>
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Hələ heç bir mesaj göndərilməyib.
          </CardContent>
        </Card>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-input">
                <th className="text-left px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Başlıq
                </th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Növ
                </th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Alıcı / Əhatə
                </th>
                <th className="text-left px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Göndərilmə tarixi
                </th>
                <th className="text-center px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Ətəraf sayı
                </th>
                <th className="text-center px-6 py-4 text-sm font-semibold text-muted-foreground">
                  Oxunmuş
                </th>
                <th className="px-6 py-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-input">
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-surface-muted transition-colors">
                  <td className="px-6 py-4">
                    <div className="max-w-xs">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                      <span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">
                        {item.preview}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDate(item.sentAt)}
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <Badge variant="outline" className="text-xs">
                      {TYPE_LABEL[item.type] || item.type}
                    </Badge>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm text-foreground">
                      {item.recipientScope || "-"}
                    </div>
                    {item.type === "individual" && item.recipientIsRead !== null && (
                      <Badge
                        variant={item.recipientIsRead ? "success" : "destructive"}
                        className="mt-1 text-[10px]"
                      >
                        {item.recipientIsRead ? "Oxunub" : "Oxunmayıb"}
                      </Badge>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-sm text-muted-foreground">
                      {formatDate(item.sentAt)}
                    </span>
                  </td>
                  <td className="text-center px-6 py-4">
                    <span className="text-sm font-medium text-foreground">
                      {item.recipientCount}
                    </span>
                  </td>
                  <td className="text-center px-6 py-4">
                    <span className={cn("text-sm font-medium", item.unreadCount > 0 ? "text-destructive" : "text-success")}>
                      {item.readCount} / {item.recipientCount}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={deletingId === item.id}
                      onClick={() => void deleteMessage(item)}
                    >
                      {deletingId === item.id ? "Silinir..." : "Sil"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMore && (
        <div className="text-center pt-4">
          <Button
            variant="outline"
            disabled={loadingMore}
            onClick={() => void loadHistory(items.length)}
          >
            {loadingMore ? "Yüklənir..." : "Daha çox mesaj göstər"}
          </Button>
        </div>
      )}
    </div>
  )
}
