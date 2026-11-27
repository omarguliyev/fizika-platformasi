"use client"

import Image from "next/image"
import { useRef, useState } from "react"

export function AvatarEditor({
  username,
  avatarUrl,
}: {
  username: string
  avatarUrl: string | null
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState(avatarUrl)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  async function uploadAvatar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setError("")
    setSaving(true)

    try {
      const formData = new FormData()
      formData.append("file", file)
      const response = await fetch("/api/users/avatar", { method: "POST", body: formData })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Profil şəklini yükləmək olmadı.")
      setCurrentAvatarUrl(data.avatarUrl)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Profil şəklini yükləmək olmadı.")
    } finally {
      setSaving(false)
      event.target.value = ""
    }
  }

  async function removeAvatar() {
    setError("")
    setSaving(true)

    try {
      const response = await fetch("/api/users/avatar", { method: "DELETE" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Profil şəklini silmək olmadı.")
      setCurrentAvatarUrl(null)
      if (data.warning) setError(data.warning)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Profil şəklini silmək olmadı.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-2 sm:w-[220px]">
      {currentAvatarUrl ? (
        <Image
          src={currentAvatarUrl}
          alt={`${username} profil şəkli`}
          width={240}
          height={240}
          className="h-36 w-36 border border-border object-contain sm:h-[220px] sm:w-[220px]"
        />
      ) : (
        <div className="flex h-36 w-36 items-center justify-center border border-border bg-surface-muted text-4xl text-muted-foreground sm:h-[220px] sm:w-[220px]">
          {username.slice(0, 1).toLocaleUpperCase("az-AZ")}
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={uploadAvatar}
      />
      <div className="flex gap-3 text-xs">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={saving}
          className="text-accent underline hover:no-underline disabled:opacity-50"
        >
          {saving ? "Yüklənir..." : "Şəkli dəyiş"}
        </button>
        {currentAvatarUrl && (
          <button
            type="button"
            onClick={removeAvatar}
            disabled={saving}
            className="text-accent underline hover:no-underline disabled:opacity-50"
          >
            Şəkli sil
          </button>
        )}
      </div>
      <p className="text-center text-[11px] text-muted-foreground">
        JPG, PNG və ya WebP · maksimum 4 MB
      </p>
      {error && <p role="alert" className="text-center text-xs text-destructive">{error}</p>}
    </div>
  )
}
