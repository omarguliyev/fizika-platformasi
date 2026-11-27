"use client"

import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/cn"
import { RichMessageEditor } from "@/components/messages/rich-message-editor"
import { MessageBody } from "@/components/messages/message-body"
import { validateMessageDocument } from "@/lib/messages"
import type { JSONContent } from "@tiptap/core"

type MessageMode = "individual" | "announcement"
type ComposerView = "edit" | "preview"

type UserRow = {
  id: string
  email: string | null
  username: string | null
  displayName: string | null
  role: string
}

export default function AdminSendMessagePage() {
  const [mode, setMode] = useState<MessageMode>("individual")
  const [recipients, setRecipients] = useState<UserRow[]>([])
  const [selectedRecipientId, setSelectedRecipientId] = useState<string | null>(null)
  const [selectedRecipient, setSelectedRecipient] = useState<UserRow | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [searchingUsers, setSearchingUsers] = useState(false)
  const [searchError, setSearchError] = useState("")
  const [title, setTitle] = useState("")
  const [content, setContent] = useState<JSONContent>({
    type: "doc",
    content: [{ type: "paragraph" }],
  })
  const [notificationId, setNotificationId] = useState(() => crypto.randomUUID())
  const [composerView, setComposerView] = useState<ComposerView>("edit")
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [sentRecipientCount, setSentRecipientCount] = useState<number | null>(null)
  const [sentWarning, setSentWarning] = useState("")

  useEffect(() => {
    let active = true
    const query = searchQuery.trim()

    if (query.length < 2) {
      const reset = setTimeout(() => {
        setRecipients([])
        setSearchingUsers(false)
        setSearchError("")
      }, 0)
      return () => {
        active = false
        clearTimeout(reset)
      }
    }

    const debounce = setTimeout(async () => {
      setSearchingUsers(true)
      setSearchError("")

      try {
        const params = new URLSearchParams({ q: query, limit: "20" })
        const response = await fetch(`/api/users/admin?${params.toString()}`, {
          cache: "no-store",
        })
        const result = await response.json()
        if (!response.ok) {
          throw new Error(
            typeof result.error === "string"
              ? result.error
              : "İstifadəçiləri axtarmaq olmadı.",
          )
        }

        const users = Array.isArray(result.data) ? (result.data as UserRow[]) : []
        if (active) {
          setRecipients(users.filter((user) => user.role !== "admin"))
        }
      } catch (searchFailure) {
        if (active) {
          setRecipients([])
          setSearchError(
            searchFailure instanceof Error
              ? searchFailure.message
              : "İstifadəçiləri axtarmaq olmadı.",
          )
        }
      } finally {
        if (active) setSearchingUsers(false)
      }
    }, 300)

    return () => {
      active = false
      clearTimeout(debounce)
    }
  }, [searchQuery])

  const handleSend = async () => {
    setError("")
    if (!title.trim()) {
      setError("Başlıq mütləq daxil edilməlidir.")
      return
    }
    const validation = validateMessageDocument(content, notificationId)
    if (!validation.document || validation.error) {
      setError(validation.error ?? "Mesaj məzmunu düzgün deyil.")
      return
    }

    if (mode === "individual") {
      if (!selectedRecipientId) {
        setError("Alıcı seçilməlidir.")
        return
      }
      setConfirming(false)
      await submitMessage()
    } else {
      // General announcement: require explicit confirmation before sending to all registered users.
      if (confirming) {
        await submitMessage()
        return
      }
      setConfirming(true)
    }
  }

  const submitMessage = async () => {
    setSubmitting(true)
    setError("")
    try {
      const requestBody: {
        type: MessageMode
        notificationId: string
        title: string
        body: unknown
        recipientId?: string
      } = {
        type: mode,
        notificationId,
        title: title.trim(),
        body: content,
      }
      if (mode === "individual" && selectedRecipientId) {
        requestBody.recipientId = selectedRecipientId
      }

      const response = await fetch("/api/admin/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      })

      const result = (await response.json()) as {
        error?: unknown
        recipientCount?: unknown
        warning?: unknown
      }
      if (!response.ok) {
        throw new Error(typeof result.error === "string" ? result.error : "Məsaj göndərilə bilmədi.")
      }

      setSentRecipientCount(
        typeof result.recipientCount === "number" ? result.recipientCount : null,
      )
      setSentWarning(typeof result.warning === "string" ? result.warning : "")
      setSent(true)
      setTitle("")
      setContent({ type: "doc", content: [{ type: "paragraph" }] })
      setNotificationId(crypto.randomUUID())
      setComposerView("edit")
      setSelectedRecipientId(null)
      setSelectedRecipient(null)
      setRecipients([])
      setSearchQuery("")
      setConfirming(false)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Məsaj göndərilə bilmədi."
      )
    } finally {
      setSubmitting(false)
    }
  }

  const isAnnouncement = mode === "announcement"
  const contentValidation = validateMessageDocument(content, notificationId)
  const contentIsValid = Boolean(contentValidation.document && !contentValidation.error)

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground">
            {isAnnouncement ? "Ümumi Elan Göndər" : "Fərdi Mesaj Göndər"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {isAnnouncement
              ? "Elanı bütün qeydiyyatdan keçmiş istifadəçilərə göndərin."
              : "Bir istifadəçiyə fərdi mesaj göndərin."}
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            type="button"
            variant={mode === "individual" ? "default" : "outline"}
            onClick={() => {
              setMode("individual")
              setConfirming(false)
            }}
            className="text-sm"
          >
            Fərdi mesaj
          </Button>
          <Button
            type="button"
            variant={mode === "announcement" ? "default" : "outline"}
            onClick={() => {
              setMode("announcement")
              setConfirming(false)
            }}
            className="text-sm"
          >
            Ümumi elan
          </Button>
        </div>
      </div>

      {!sent && (
        <Card className="max-w-5xl">
          <CardHeader>
            <CardTitle>
              {isAnnouncement ? "Elanın Tərtibi" : "Mesajın Tərtibi"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {mode === "individual" ? (
              <>
                <div className="space-y-2">
                  <Label>Alıcı</Label>
                  <div className="relative">
                    <Input
                      id="admin-message-recipient-search"
                      placeholder="İstifadəçi axtarış (ad və ya e-poçt)..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value)
                        setSelectedRecipientId(null)
                        setSelectedRecipient(null)
                      }}
                      disabled={submitting}
                      className="w-full pl-10"
                    />
                    <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                      <svg
                        className="w-4 h-4 text-muted-foreground"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z"
                        />
                      </svg>
                    </div>
                  </div>
                  {recipients.length > 0 && (
                    <div className="border border-input rounded-md max-h-48 overflow-y-auto bg-background">
                      {recipients.map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          onClick={() => {
                            setSelectedRecipientId(user.id)
                            setSelectedRecipient(user)
                            setSearchQuery("")
                            setRecipients([])
                          }}
                          disabled={submitting}
                          className={cn(
                            "w-full flex items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-surface-muted",
                            selectedRecipientId === user.id
                              ? "bg-accent text-accent-foreground"
                              : "text-foreground"
                          )}
                        >
                          <span className="truncate">
                            {user.displayName || user.username || user.email || "İstifadəçi"}
                          </span>
                          <span className="ml-auto text-xs text-muted-foreground">
                            {user.username ? `@${user.username}` : ""}
                            {user.username && user.email ? " · " : ""}
                            {user.email || ""}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchingUsers && (
                    <p className="text-xs text-muted-foreground" role="status">
                      İstifadəçilər axtarılır...
                    </p>
                  )}
                  {!searchingUsers && !searchError && searchQuery.trim().length >= 2 && recipients.length === 0 && (
                    <p className="text-xs text-muted-foreground">
                      Bu axtarışa uyğun istifadəçi tapılmadı.
                    </p>
                  )}
                  {searchError && (
                    <p role="alert" className="text-xs text-destructive">
                      {searchError}
                    </p>
                  )}
                  {selectedRecipient && (
                    <p className="text-xs text-success">
                      Seçilib: {selectedRecipient.displayName || selectedRecipient.username || "İstifadəçi"}
                      {selectedRecipient.email ? ` · ${selectedRecipient.email}` : ""}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-input bg-surface-muted p-4">
                <div className="flex items-center gap-2">
                  <Badge variant="info">Ümumi elan</Badge>
                  <span className="text-sm text-muted-foreground">
                    Bu elan qeydiyyatdan keçmiş istifadəçilərə göndəriləcək
                    (administratorlar xaric). Hər kəsin oxunma vəziyyəti ayrıca saxlanacaq.
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>Başlıq</Label>
              <Input
                id="admin-message-title"
                placeholder="Mesaj başlığı..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={submitting}
                maxLength={200}
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Label>Mesaj məzmunu</Label>
                <div className="inline-flex rounded-md border border-input p-1">
                  {(["edit", "preview"] as const).map((view) => (
                    <button
                      key={view}
                      type="button"
                      aria-pressed={composerView === view}
                      onClick={() => setComposerView(view)}
                      className={cn(
                        "rounded px-3 py-1.5 text-sm font-medium",
                        composerView === view
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {view === "edit" ? "Redaktə" : "Önizləmə"}
                    </button>
                  ))}
                </div>
              </div>
              {composerView === "edit" ? (
                <RichMessageEditor
                  key={notificationId}
                  messageId={notificationId}
                  value={content}
                  onChange={setContent}
                  disabled={submitting}
                />
              ) : (
                <div className="min-h-80 rounded-lg border border-input bg-background p-6">
                  <p className="border-b border-input pb-4 text-sm text-muted-foreground">
                    {isAnnouncement ? "Fizika Platforması · Ümumi elan" : "Fizika Platforması · Fərdi mesaj"}
                  </p>
                  <h3 className="py-5 text-2xl font-semibold text-foreground">
                    {title || "Başlıq"}
                  </h3>
                  <MessageBody
                    content={content}
                    notificationId={notificationId}
                    className="mx-auto max-w-3xl text-foreground"
                  />
                </div>
              )}
              {contentValidation.error && (
                <p className="text-xs text-muted-foreground">
                  {contentValidation.error}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-input bg-surface p-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-secondary-foreground" aria-hidden="true">
                  📢
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-semibold text-foreground">
                    {title || "Başlıq burada görünəcək"}
                  </h4>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {contentValidation.document
                      ? "Formatlaşdırma və şəkillər istifadəçiyə eyni ardıcıllıqla göstəriləcək."
                      : "Mesaj məzmunu əlavə edin."}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Göndəriləcək:{" "}
                {isAnnouncement
                  ? "Bütün qeydiyyatdan keçmiş istifadəçilərə"
                  : selectedRecipientId
                    ? selectedRecipient?.username || selectedRecipient?.email || "Seçilmiş istifadəçi"
                    : "Alıcı seçilməyib"}
              </p>
            </div>

            {isAnnouncement && confirming && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-foreground">
                <p className="font-medium text-destructive">Təsdiq tələb olunur</p>
                <p className="mt-1 text-muted-foreground">
                  Bu elan bütün qeydiyyatdan keçmiş istifadəçilərə göndəriləcək və hər bir istifadəçinin
                  oxunma vəziyyəti ayrıca idarə olunacaq.
                </p>
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={submitting}>
                Ləğv Et
              </Button>
              {isAnnouncement && confirming ? (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={handleSend}
                  disabled={submitting || !contentIsValid}
                >
                  {submitting ? "Göndərilir..." : "Hamısına göndər"}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="default"
                  onClick={handleSend}
                  disabled={submitting || !title.trim() || !contentIsValid || (mode === "individual" && !selectedRecipientId)}
                >
                  {submitting ? "Göndərilir..." : isAnnouncement ? "Təsdiqlə və göndər" : "Mesajı göndər"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {sent && (
        <Card variant="success">
          <CardContent className="p-6 text-center">
            <div className="text-success text-2xl mb-3" aria-hidden="true">
              ✓
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              {isAnnouncement ? "Elan göndərildi." : "Mesaj göndərildi."}
            </h3>
            <p className="text-sm text-muted-foreground">
              {isAnnouncement
                ? `Ümumi elan ${sentRecipientCount ?? "bütün"} istifadəçiyə çatdırıldı.`
                : "Fərdi mesaj seçilmiş istifadəçiyə göndərildi."}
            </p>
            {sentWarning && (
              <p className="mt-2 text-sm text-warning" role="status">
                {sentWarning}
              </p>
            )}
            <Button type="button" variant="outline" onClick={() => setSent(false)} className="mt-4">
              Yenidən göndər
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
