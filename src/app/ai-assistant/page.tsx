"use client"

import Image from "next/image"
import { useState } from "react"
import Link from "next/link"
import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { SectionHeader, SectionTitle, SectionDescription } from "@/components/ui/section"
import { Card, CardContent } from "@/components/ui/card"

type Message = {
  id: string
  content: string
  isUser: boolean
}

function renderAssistantMessage(content: string) {
  return content
    .split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*)/g)
    .map((part, index) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={index}>{part.slice(2, -2)}</strong>
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={index} className="rounded bg-background/70 px-1 py-0.5">
            {part.slice(1, -1)}
          </code>
        )
      }
      if (part.startsWith("*") && part.endsWith("*")) {
        return <em key={index}>{part.slice(1, -1)}</em>
      }
      return part
    })
}

function AssistantLogo({
  size = "h-10 w-10",
  animated = false,
}: {
  size?: string
  animated?: boolean
}) {
  return (
    <div
      className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-white ${
        animated ? "animate-pulse" : ""
      }`}
    >
      <Image
        src="/si-logo.png"
        alt=""
        width={40}
        height={40}
        className="h-full w-full scale-110 rounded-lg object-contain"
      />
    </div>
  )
}

export default function AIAssistantPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      content: "Salam! Mən Fizika Dostunuzam.",
      isUser: false,
    },
  ])

  const [input, setInput] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [requiresAccount, setRequiresAccount] = useState(false)

  const sendMessage = async () => {
    const trimmedInput = input.trim()

    if (!trimmedInput || loading) {
      return
    }

    const userMessage: Message = {
      id: Date.now().toString(),
      content: trimmedInput,
      isUser: true,
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setLoading(true)
    setError(null)
    setRequiresAccount(false)

    try {
      const response = await fetch("/api/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message: trimmedInput,
        }),
      })

      // Read text first so non-JSON server errors don't crash the frontend.
      const responseText = await response.text()

      let data: {
        message?: string
        error?: string
      } = {}

      try {
        data = JSON.parse(responseText)
      } catch {
        // Server returned something other than JSON.
      }

      if (!response.ok) {
        setRequiresAccount(response.status === 401)
        throw new Error(
          data.error ||
            `Server xətası (${response.status}). Zəhmət olmasa yenidən cəhd edin.`
        )
      }

      const aiContent = data.message

      if (!aiContent) {
        throw new Error("Süni intellektdən boş cavab alındı.")
      }

      const aiMessage: Message = {
        id: `${Date.now()}-ai`,
        content: aiContent,
        isUser: false,
      }

      setMessages((prev) => [...prev, aiMessage])
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : "Naməlum xəta baş verdi."

      setError(errorMessage)
      console.error("AI frontend error:", err)
    } finally {
      setLoading(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      void sendMessage()
    }
  }

  return (
    <PageShell className="bg-background">
      <PageSection size="xl">
        <SectionHeader>
          <SectionTitle>Süni İntellekt Köməkçisi</SectionTitle>
          <SectionDescription>
            Fizika məsələlərinin həllində süni intellektdən yardım alın,
            anlayışları mənimsəyin və həll üsullarını öyrənin.
          </SectionDescription>
        </SectionHeader>

        <div className="max-w-4xl mx-auto">
          <Card className="overflow-hidden rounded-2xl border border-input bg-background shadow-lg">
            <CardContent className="p-0">
              <div className="p-8">
                {/* Chat header */}
                <div className="mb-8 border-b border-input pb-4">
                  <div className="flex items-center space-x-4">
                    <AssistantLogo size="h-12 w-12" />
                    <div className="hidden">
                      <svg
                        className="h-6 w-6 text-white"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M12 8c4.418 0 8 3.582 8 8s-3.582 8-8 8-8-3.582-8-8 3.582-8 8-8zm0-2C6.477 6 2 10.477 2 16s4.477 10 10 10 10-4.477 10-10S17.523 6 12 6zm0 12c-2.21 0-4-1.79-4-4s1.79-4 4-4 4-1.79 4-4 4z"
                        />
                      </svg>
                    </div>

                    <div>
                      <h2 className="mb-1 text-xl font-semibold text-foreground">
                        Fizika Dostunuz
                      </h2>

                      <p className="text-sm text-muted-foreground">
                        Fizika problemlərinin həllində sizə kömək edir
                      </p>
                    </div>
                  </div>
                </div>

                {/* Messages */}
                <div className="mb-6 h-[500px] space-y-4 overflow-y-auto pb-4">
                  {messages.map((msg) => (
                    <div key={msg.id} className="flex items-start space-x-4">
                      {msg.isUser ? (
                        <>
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted">
                            <svg
                              className="h-6 w-6 text-muted-foreground"
                              fill="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path d="M12 12c2.761 0 5-2.239 5-5s-2.239-5-5-5-5 2.239-5 5 2.239 5 5 5zm0 2c-3.314 0-6 2.239-6 5v1h12v-1c0-2.761-2.686-5-6-5z" />
                            </svg>
                          </div>

                          <div className="max-w-[80%] rounded-xl bg-accent p-4 text-accent-foreground">
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          </div>
                        </>
                      ) : (
                        <>
                          <AssistantLogo />
                          <div className="hidden">
                            <svg
                              className="h-6 w-6 text-white"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M12 8c4.418 0 8 3.582 8 8s-3.582 8-8 8-8-3.582-8-8 3.582-8 8-8zm0-2C6.477 6 2 10.477 2 16s4.477 10 10 10 10-4.477 10-10S17.523 6 12 6zm0 12c-2.21 0-4-1.79-4-4s1.79-4 4-4 4-1.79 4-4 4z"
                              />
                            </svg>
                          </div>

                          <div className="max-w-[80%] rounded-xl bg-muted p-4 text-foreground">
                            <p className="whitespace-pre-wrap">
                              {renderAssistantMessage(msg.content)}
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  ))}

                  {/* Loading */}
                  {loading && (
                    <div className="flex items-start space-x-4">
                      <AssistantLogo animated />
                      <div className="hidden">
                        <svg
                          className="h-6 w-6 animate-pulse text-white"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8c4.418 0 8 3.582 8 8s-3.582 8-8 8-8-3.582-8-8 3.582-8 8-8zm0-2C6.477 6 2 10.477 2 16s4.477 10 10 10 10-4.477 10-10S17.523 6 12 6zm0 12c-2.21 0-4-1.79-4-4s1.79-4 4-4 4-1.79 4-4 4z"
                          />
                        </svg>
                      </div>

                      <div className="max-w-[80%] rounded-xl bg-muted p-4 text-foreground">
                        <p className="italic">Fikirləşir...</p>
                      </div>
                    </div>
                  )}

                  {/* Error */}
                  {error && (
                    <div className="flex items-start space-x-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-destructive/10">
                        <svg
                          className="h-6 w-6 text-destructive"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M12 8v4m0 4h.01M12 22C6.477 22 2 17.523 2 12S6.477 2 12 2s10 4.477 10 10-4.477 10-10 10z"
                          />
                        </svg>
                      </div>

                      <div className="max-w-[80%] rounded-xl bg-destructive/10 p-4 text-destructive">
                        <p className="text-sm">{error}</p>
                        {requiresAccount && (
                          <p className="mt-3 text-sm">
                            <Link
                              className="font-medium underline text-accent hover:text-accent-foreground"
                              href="/login?callbackUrl=%2Fai-assistant"
                            >
                              Daxil olun
                            </Link>
                            {" və ya "}
                            <Link
                              className="font-medium underline text-accent hover:text-accent-foreground"
                              href="/signup?callbackUrl=%2Fai-assistant"
                            >
                              hesab yaradın
                            </Link>
                            {" — AI köməkçisi yalnız hesabı olan istifadəçilər üçündür."}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Input */}
                <div className="flex gap-3">
                  <textarea
                    placeholder="Fizika sualınızı yazın..."
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={loading}
                    rows={3}
                    className="min-h-[80px] flex-1 resize-none rounded-xl border border-input bg-background px-4 text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                  />

                  <button
                    type="button"
                    onClick={() => void sendMessage()}
                    disabled={loading || !input.trim()}
                    className="rounded-xl bg-accent px-6 py-4 font-medium text-accent-foreground transition hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loading ? "Göndərilir..." : "Göndər"}
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageSection>
    </PageShell>
  )
}
