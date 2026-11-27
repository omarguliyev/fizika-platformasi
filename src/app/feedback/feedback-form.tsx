"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/input"

export default function FeedbackForm() {
  const [message, setMessage] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [submitted, setSubmitted] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setSubmitted(false)
    setSubmitting(true)

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      })
      const result = await response.json()

      if (!response.ok) {
        throw new Error(
          typeof result.error === "string"
            ? result.error
            : "Mesajı göndərmək olmadı. Yenidən cəhd edin.",
        )
      }

      setMessage("")
      setSubmitted(true)
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Mesajı göndərmək olmadı. Yenidən cəhd edin.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-xl border border-border bg-surface p-6 shadow-sm"
    >
      <div className="space-y-2">
        <Label htmlFor="feedback-message">Mesajınız</Label>
        <textarea
          id="feedback-message"
          name="message"
          required
          maxLength={3000}
          rows={7}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Fikrinizi, təklifinizi və ya arzunuzu yazın..."
          disabled={submitting}
          className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <p className="text-right text-xs text-muted-foreground">
          {message.length}/3000
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {submitted && (
        <p role="status" className="rounded-md bg-surface-success p-3 text-sm text-success">
          Mesajınız göndərildi. Vaxt ayırdığınız üçün təşəkkür edirik!
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={submitting}>
          {submitting ? "Göndərilir..." : "Mesajı göndər"}
        </Button>
        <Link
          href="/"
          className="text-center text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Ana səhifəyə qayıt
        </Link>
      </div>
    </form>
  )
}
