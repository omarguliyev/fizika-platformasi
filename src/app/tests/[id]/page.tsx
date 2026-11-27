"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import { PageShell } from "@/components/layout/page-shell"
import { PageSection } from "@/components/layout/page-shell"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type Question = {
  id: string
  text: string
  questionType: string
  points: number
  options: { id: string; text: string }[]
}

type Test = {
  resource: { id: string; title: string }
  instructions: string | null
  questions: Question[]
}

export default function TestPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [test, setTest] = useState<Test | null>(null)
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({})
  const [result, setResult] = useState<{
    score: number
    maxScore: number
    percentage: number
    correctCount: number
    incorrectCount: number
  } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    fetch(`/api/tests/${id}`).then(async (response) => {
      const data = await response.json()
      if (response.status === 401) {
        router.push(`/login?callbackUrl=${encodeURIComponent(`/tests/${id}`)}`)
        return
      }
      if (!response.ok) throw new Error(data.error || "Testi yükləmək olmadı.")
      setTest(data && typeof data === "object" && Array.isArray(data.questions) ? data : null)
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Xəta baş verdi."))
  }, [id, router])

  function updateAnswer(question: Question, value: string) {
    setAnswers((current) => {
      if (question.questionType !== "MULTIPLE_CHOICE") return { ...current, [question.id]: value }
      const selected = Array.isArray(current[question.id]) ? current[question.id] as string[] : []
      return { ...current, [question.id]: selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value] }
    })
  }

  async function submit() {
    const response = await fetch(`/api/tests/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    })
    const data = await response.json()
    if (!response.ok) {
      setError(data.error || "Cavabları göndərmək olmadı.")
      return
    }
    setResult(data && typeof data === "object" && typeof data.score === "number" ? data : null)
  }

  return (
    <PageShell className="bg-background">
      <PageSection size="xl">
        {error ? (
          <div className="max-w-3xl py-8 text-center text-destructive">{error}</div>
        ) : !test ? (
          <div className="max-w-3xl py-8 flex items-center justify-center">Yüklənir...</div>
        ) : (
          <div className="max-w-3xl space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-foreground">{test.resource.title}</h1>
              {test.instructions && (
                <p className="mt-2 text-sm text-muted-foreground">{test.instructions}</p>
              )}
            </div>

            {result ? (
              <Card>
                <CardHeader>
                  <CardTitle>Nəticə</CardTitle>
                </CardHeader>
                <CardContent className="p-6">
                  <p className="mb-2">
                    {result.score}/{result.maxScore} bal · {result.percentage.toFixed(1)}%
                  </p>
                  <p className="text-muted-foreground">
                    {result.correctCount} düzgün, {result.incorrectCount} səhv cavab
                  </p>
                  <Link
                    href="/profile"
                    className="mt-4 inline-block text-sm font-medium text-accent hover:text-accent-foreground hover:underline"
                  >
                    Tərəqqimə bax
                  </Link>
                </CardContent>
              </Card>
            ) : (
              <>
                {test.questions.map((question, index) => (
                  <Card key={question.id} className="p-5">
                    <CardHeader>
                      <CardTitle className="text-base">
                        {index + 1}. {question.text} <span className="text-sm text-muted-foreground">({question.points} bal)</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      {question.questionType === "OPEN_ANSWER" ? (
                        <Input
                          required
                          className="mt-3 w-full"
                          placeholder="Cavabınızı buraya yazın..."
                          onChange={(event) => updateAnswer(question, event.target.value)}
                        />
                      ) : (
                        <div className="mt-3 space-y-2">
                          {question.options.map((option) => (
                            <label key={option.id} className="flex items-center gap-2 cursor-pointer">
                              <input
                                type={question.questionType === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                                name={question.id}
                                checked={
                                  Array.isArray(answers[question.id])
                                    ? (answers[question.id] as string[]).includes(option.id)
                                    : answers[question.id] === option.id
                                }
                                onChange={() => updateAnswer(question, option.id)}
                                className="rounded border-input text-accent focus:ring-accent"
                              />
                              {option.text}
                            </label>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
                <Button type="button" onClick={submit} className="w-full">
                  Göndər
                </Button>
              </>
            )}
          </div>
        )}
      </PageSection>
    </PageShell>
  )
}
