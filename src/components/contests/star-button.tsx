"use client"

import { FavoriteStarButton } from "@/components/ui/favorite-star-button"

interface StarButtonProps {
  contestId: string
  isFavorited: boolean
  className?: string
}

export default function StarButton({
  contestId,
  isFavorited,
  className = "",
}: StarButtonProps) {
  return (
    <FavoriteStarButton
      favoriteUrl={`/api/contests/${encodeURIComponent(contestId)}/favorite`}
      isFavorited={isFavorited}
      className={className}
    />
  )
}
