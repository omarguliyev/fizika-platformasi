"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

type FavoriteStarButtonProps = {
  favoriteUrl: string
  isFavorited: boolean
  className?: string
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  )
}

export function FavoriteStarButton({
  favoriteUrl,
  isFavorited,
  className = "",
}: FavoriteStarButtonProps) {
  const router = useRouter()
  const [isFavoritedLocal, setIsFavoritedLocal] = useState(isFavorited)
  const [toggling, setToggling] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")

  async function toggleFavorite() {
    setToggling(true)
    setErrorMessage("")

    try {
      const response = await fetch(favoriteUrl, { method: "POST" })
      const data = (await response.json().catch(() => ({}))) as {
        favorited?: boolean
        error?: string
      }

      if (!response.ok) {
        if (response.status === 401) {
          router.push(`/login?callbackUrl=${encodeURIComponent(window.location.href)}`)
          return
        }
        throw new Error(data.error || "Təyin statusunu dəyişmək olmadı.")
      }
      if (typeof data.favorited !== "boolean") {
        throw new Error("Təyin statusu yenilənmədi.")
      }

      setIsFavoritedLocal(data.favorited)
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Təyin statusunu dəyişmək olmadı.",
      )
    } finally {
      setToggling(false)
    }
  }

  return (
    <span className="inline-flex flex-col items-center">
      <button
        type="button"
        onClick={toggleFavorite}
        disabled={toggling}
        aria-label={isFavoritedLocal ? "Təyindən çıxar" : "Təyinə əlavə et"}
        aria-pressed={isFavoritedLocal}
        className={`
          inline-flex items-center justify-center rounded-md p-1.5 text-xs
          transition-colors disabled:cursor-wait disabled:opacity-60
          ${isFavoritedLocal
            ? "bg-accent/10 text-accent hover:bg-accent/20"
            : "text-muted-foreground hover:bg-accent hover:text-accent"}
          ${className}
        `}
      >
        <StarIcon filled={isFavoritedLocal} />
      </button>
      {errorMessage && (
        <span role="alert" className="mt-1 max-w-32 text-center text-xs text-destructive">
          {errorMessage}
        </span>
      )}
    </span>
  )
}
