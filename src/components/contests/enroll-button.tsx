"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"

interface EnrollButtonProps {
  contestId: string
  enrolled: boolean
  className?: string
}

export default function EnrollButton({
  contestId,
  enrolled,
  className,
}: EnrollButtonProps) {
  const router = useRouter()
  const [loading, setLoading] = React.useState(false)
  const [done, setDone] = React.useState(enrolled)

  async function handleEnroll() {
    if (done || loading) return
    setLoading(true)
    try {
      const response = await fetch(`/api/contests/${contestId}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      })
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string }
        alert(body.error || "Kontestə qoşulmaq olmadı.")
        return
      }
      setDone(true)
      router.refresh()
    } catch {
      alert("Kontestə qoşulmaq olmadı.")
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <Button
        variant="outline"
        size="sm"
        disabled
        className={cn("w-full", className)}
      >
        Qeydiyyatdan keçilib
      </Button>
    )
  }

  return (
    <Button
      variant="default"
      size="sm"
      onClick={handleEnroll}
      disabled={loading}
      className={cn("w-full", className)}
    >
      {loading ? "Yüklənir..." : "Qeydiyyatdan keç"}
    </Button>
  )
}

function cn(...classes: (string | undefined | null | boolean)[]) {
  return classes.filter(Boolean).join(" ")
}
