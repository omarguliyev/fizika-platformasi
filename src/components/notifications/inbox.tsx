"use client"

import Link from "next/link"
import { FormEvent, useCallback, useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/ui/loading"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/cn"
import { notifyNotificationsChanged } from "@/lib/notification-client"

type InboxItem = {
  id: string
  recipientId: string
  title: string
  preview: string
  type: "individual" | "announcement"
  createdAt: string
  isRead: boolean
  readAt: string | null
}

type InboxFilter = "all" | "unread" | "announcements"

type InboxResponse = {
  data?: InboxItem[]
  count?: number
  unreadCount?: number
  hasMore?: boolean
  error?: string
}

type NotificationsInboxProps = {
  initialSearch: string
  initialFilter: InboxFilter
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString("az-AZ", {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

function inboxUrl(search: string, filter: InboxFilter): string {
  const params = new URLSearchParams()
  if (search) params.set("q", search)
  if (filter !== "all") params.set("filter", filter)
  const query = params.toString()
  return query ? `/notifications?${query}` : "/notifications"
}

export function NotificationsInbox({
  initialSearch,
  initialFilter,
}: NotificationsInboxProps) {
  const [items, setItems] = useState<InboxItem[]>([])
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [filter, setFilter] = useState<InboxFilter>(initialFilter)
  const [count, setCount] = useState(0)
  const [unreadCount, setUnreadCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState("")
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const loadNotifications = useCallback(
    async (
      offset = 0,
      searchTerm = search,
      selectedFilter = filter,
      append = false,
    ) => {
      if (append) setLoadingMore(true)
      else setLoading(true)
      setError("")

      try {
        const params = new URLSearchParams({ offset: String(offset) })
        if (searchTerm) params.set("q", searchTerm)
        if (selectedFilter !== "all") params.set("filter", selectedFilter)
        const response = await fetch(`/api/notifications?${params.toString()}`, {
          cache: "no-store",
        })
        const result = (await response.json()) as InboxResponse
        if (!response.ok) {
          throw new Error(result.error ?? "Mesajları yükləmək olmadı.")
        }

        const rows = Array.isArray(result.data) ? result.data : []
        setItems((current) => (append ? [...current, ...rows] : rows))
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
    },
    [filter, search],
  )

  useEffect(() => {
    // Load the current inbox page on mount and whenever its search or filter changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadNotifications(0, search, filter)
  }, [filter, loadNotifications, search])

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextSearch = searchInput.trim().slice(0, 100)
    setSearch(nextSearch)
    window.history.replaceState(null, "", inboxUrl(nextSearch, filter))
  }

  function selectFilter(nextFilter: InboxFilter) {
    setFilter(nextFilter)
    window.history.replaceState(null, "", inboxUrl(search, nextFilter))
  }

  async function changeReadState(item: InboxItem) {
    setUpdatingId(item.id)
    setError("")
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isRead: !item.isRead }),
      })
      const result = (await response.json()) as InboxResponse
      if (!response.ok) throw new Error(result.error ?? "Mesaj statusunu dəyişmək olmadı.")

      setItems((current) =>
        current.map((currentItem) =>
          currentItem.id === item.id
            ? {
                ...currentItem,
                isRead: !item.isRead,
                readAt: item.isRead ? null : new Date().toISOString(),
              }
            : currentItem,
        ),
      )
      if (typeof result.unreadCount === "number") {
        setUnreadCount(result.unreadCount)
        notifyNotificationsChanged(result.unreadCount)
      }
      if (filter === "unread" && !item.isRead) {
        void loadNotifications(0, search, filter)
      }
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Mesaj statusunu dəyişmək olmadı.",
      )
    } finally {
      setUpdatingId(null)
    }
  }

  async function markAllRead() {
    setUpdatingId("all")
    setError("")
    try {
      const response = await fetch("/api/notifications/read-all", { method: "POST" })
      const result = (await response.json()) as { error?: string }
      if (!response.ok) throw new Error(result.error ?? "Mesajları oxunmuş etmək olmadı.")

      const readAt = new Date().toISOString()
      setItems((current) => current.map((item) => ({ ...item, isRead: true, readAt })))
      setUnreadCount(0)
      notifyNotificationsChanged(0)
      if (filter === "unread") void loadNotifications(0, search, filter)
    } catch (updateError) {
      setError(
        updateError instanceof Error
          ? updateError.message
          : "Mesajları oxunmuş etmək olmadı.",
      )
    } finally {
      setUpdatingId(null)
    }
  }

  const currentInbox = inboxUrl(search, filter)
  const emptyDescription =
    filter === "unread"
      ? "Hazırda oxunmamış mesajınız yoxdur."
      : filter === "announcements"
        ? "Hələ sizə ümumi elan göndərilməyib."
        : "Fərdi mesajlar və ümumi elanlar burada görünəcək."

  return (
    <main className="container mx-auto max-w-7xl px-4 py-8">
      <header className="mb-7">
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Gələnlər</h1>
        <p className="mt-2 text-muted-foreground">
          Sizə göndərilmiş fərdi mesajlar və elanlar.
        </p>
      </header>

      {error && (
        <div role="alert" className="mb-5 rounded-md bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Mesaj qovluqları" className="flex gap-2 overflow-x-auto md:flex-col">
          {(
            [
              ["all", "Gələnlər", count],
              ["unread", "Oxunmamış", unreadCount],
              ["announcements", "Elanlar", null],
            ] as const
          ).map(([value, label, badgeCount]) => (
            <button
              key={value}
              type="button"
              onClick={() => selectFilter(value)}
              aria-current={filter === value ? "page" : undefined}
              className={cn(
                "flex shrink-0 items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-sm font-medium transition-colors",
                filter === value
                  ? "bg-accent/10 text-accent"
                  : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <span>{label}</span>
              {badgeCount !== null && badgeCount > 0 && (
                <Badge variant={value === "unread" ? "destructive" : "outline"}>
                  {badgeCount}
                </Badge>
              )}
            </button>
          ))}
        </nav>

        <section className="min-w-0 overflow-hidden rounded-xl border border-input bg-surface shadow-sm">
          <div className="flex flex-col gap-3 border-b border-input p-4 sm:flex-row sm:items-center">
            <form onSubmit={applySearch} className="flex min-w-0 flex-1 gap-2">
              <Input
                type="search"
                value={searchInput}
                maxLength={100}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Mövzu və ya məzmun üzrə axtar..."
                aria-label="Mesaj axtarışı"
              />
              <Button type="submit" variant="outline">Axtar</Button>
            </form>
            <div className="flex items-center justify-between gap-3">
              <span className="whitespace-nowrap text-sm text-muted-foreground">
                {count} mesaj
              </span>
              {unreadCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={updatingId === "all"}
                  onClick={() => void markAllRead()}
                >
                  {updatingId === "all" ? "Yenilənir..." : "Hamısını oxunmuş et"}
                </Button>
              )}
            </div>
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-muted-foreground" role="status">
              Mesajlar yüklənir...
            </div>
          ) : items.length === 0 ? (
            <div className="px-5 py-12">
              <EmptyState
                title={search ? "Axtarış nəticəsi yoxdur" : "Mesaj yoxdur"}
                description={search ? "Başqa sözlə axtarmağa çalışın." : emptyDescription}
              />
            </div>
          ) : (
            <div className="divide-y divide-input">
              {items.map((item) => (
                <article
                  key={item.id}
                  className={cn(
                    "flex items-start gap-3 px-4 py-4 transition-colors hover:bg-surface-muted sm:px-5",
                    !item.isRead && "bg-accent/[0.04]",
                  )}
                >
                  <span
                    aria-label={item.isRead ? "Oxunub" : "Oxunmayıb"}
                    className={cn(
                      "mt-2 h-2.5 w-2.5 shrink-0 rounded-full",
                      item.isRead ? "bg-transparent" : "bg-accent",
                    )}
                  />
                  <Link
                    href={`/notifications/${item.id}?returnTo=${encodeURIComponent(currentInbox)}`}
                    className="min-w-0 flex-1"
                    aria-label={`${item.isRead ? "" : "Oxunmamış: "}${item.title}`}
                  >
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center">
                      <span className={cn("text-sm text-foreground", !item.isRead && "font-bold")}>
                        Fizika Platforması
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {item.type === "announcement" ? "Ümumi elan" : "Fərdi mesaj"}
                      </span>
                      {item.type === "announcement" && (
                        <Badge variant="info" className="w-fit text-[10px]">ELAN</Badge>
                      )}
                    </div>
                    <p className={cn("mt-1 truncate text-sm text-foreground", !item.isRead && "font-semibold")}>
                      {item.title}
                    </p>
                    <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">
                      {item.preview}
                    </p>
                  </Link>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <time
                      dateTime={item.createdAt}
                      className={cn("whitespace-nowrap text-xs text-muted-foreground", !item.isRead && "font-semibold text-foreground")}
                    >
                      {formatDate(item.createdAt)}
                    </time>
                    <button
                      type="button"
                      disabled={updatingId === item.id}
                      onClick={() => void changeReadState(item)}
                      className="text-xs font-medium text-accent hover:underline disabled:opacity-50"
                    >
                      {updatingId === item.id
                        ? "Yenilənir..."
                        : item.isRead
                          ? "Oxunmamış et"
                          : "Oxunmuş et"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {hasMore && !loading && (
            <div className="border-t border-input p-4 text-center">
              <Button
                type="button"
                variant="outline"
                disabled={loadingMore}
                onClick={() =>
                  void loadNotifications(items.length, search, filter, true)
                }
              >
                {loadingMore ? "Yüklənir..." : "Daha çox mesaj"}
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
