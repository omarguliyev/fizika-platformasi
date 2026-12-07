"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { MathExpressionField } from "@/components/MathExpressionField"
import { MathText } from "@/components/MathText"

interface Choice {
  id: string
  text: string
}

interface ProblemSolveFormProps {
  questionId: string
  isSignedIn: boolean
  isSolved?: boolean
  onSolved?: () => void
  questionType?: string | null
  choices?: Choice[]
}

export function ProblemSolveForm({
  questionId,
  isSignedIn,
  isSolved = false,
  onSolved,
  questionType: initialQuestionType,
  choices: initialChoices,
}: ProblemSolveFormProps) {
  const router = useRouter()
  const questionType = initialQuestionType ?? null
  const choices = initialChoices ?? []
  const [answer, setAnswer] = useState("")
  const [selectedChoiceIds, setSelectedChoiceIds] = useState<Set<string>>(new Set())
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{
    type: "success" | "error"
    message: string
  } | null>(null)

  const isChoiceBased = useMemo(() => {
    return questionType === "multiple_choice" || questionType === "multiple_select"
  }, [questionType])

  const isMultipleSelect = questionType === "multiple_select"
  const isMathematical = questionType === "mathematical"

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAnswer(e.target.value)
    setSelectedChoiceIds(new Set())
    setResult(null)
  }

  const handleChoiceToggle = (choiceId: string) => {
    setAnswer("")
    setResult(null)
    const next = new Set(selectedChoiceIds)
    if (next.has(choiceId)) {
      next.delete(choiceId)
    } else {
      if (!isMultipleSelect) {
        next.clear()
      }
      next.add(choiceId)
    }
    setSelectedChoiceIds(next)
  }

  const getPayload = () => {
    if (isChoiceBased) {
      return { answer: Array.from(selectedChoiceIds).join(",") }
    }
    return { answer }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setResult(null)

    try {
      const response = await fetch(`/api/problems/${questionId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(getPayload()),
      })

      const data = await response.json()

      if (response.status === 401) {
        const returnTo = `${window.location.pathname}${window.location.search}`
        router.push(`/login?callbackUrl=${encodeURIComponent(returnTo)}`)
        return
      }
      if (!response.ok) {
        setResult({ type: "error", message: data.error || "Cavab gönderilə bilmədi." })
        return
      }

      if (data.isCorrect === true) {
        setResult({
          type: "success",
          message: "Düzgün cavab! İstədiyiniz qədər məşq edə bilərsiniz.",
        })
        onSolved?.()
        return
      }

      setResult({
        type: "error",
        message: data.message || "Cavab yanlışdır. Yenidən cəhd edin.",
      })
    } catch {
      setResult({ type: "error", message: "Şəbəkə xətası baş verdi." })
    } finally {
      setSubmitting(false)
    }
  }

  const isAnswerEmpty = () => {
    if (isChoiceBased) return selectedChoiceIds.size === 0
    return answer.trim().length === 0
  }

  return (
    <div className="space-y-3">
      {isSignedIn ? (
        <form onSubmit={handleSubmit} className="space-y-3">
          {!isChoiceBased ? (
            <div className="space-y-2">
              <label htmlFor="problem-answer" className="block text-sm font-medium text-foreground">
                Cavabınız
              </label>
              {isMathematical ? (
                <MathExpressionField
                  id="problem-answer"
                  label="Cavabınız"
                  value={answer}
                  onChange={(value) => {
                    setAnswer(value)
                    setResult(null)
                  }}
                  disabled={submitting}
                />
              ) : (
                <Input
                  id="problem-answer"
                  type="text"
                  placeholder="Cavabınızı yazın"
                  value={answer}
                  onChange={handleTextChange}
                  disabled={submitting}
                />
              )}
            </div>
          ) : (
            <fieldset disabled={submitting} className="space-y-2">
              <legend className="mb-2 text-sm font-medium text-foreground">
                {isMultipleSelect ? "Bütün düzgün variantları seçin" : "Bir cavab seçin"}
              </legend>
              {choices.map((choice) => (
                <label
                  key={choice.id}
                  className={`flex items-start gap-3 border px-3 py-2.5 text-sm transition-colors ${
                    selectedChoiceIds.has(choice.id)
                      ? "border-accent bg-accent/10"
                      : "border-input hover:bg-surface-muted"
                  } cursor-pointer`}
                >
                  <input
                    type={isMultipleSelect ? "checkbox" : "radio"}
                    checked={selectedChoiceIds.has(choice.id)}
                    onChange={() => handleChoiceToggle(choice.id)}
                    className="mt-0.5 border-input text-accent"
                  />
                  <MathText text={choice.text} className="text-foreground" />
                </label>
              ))}
            </fieldset>
          )}
          <Button
            type="submit"
            variant="default"
            className="w-full"
            disabled={submitting || isAnswerEmpty()}
          >
            {submitting ? "Gönderilir…" : "Göndər"}
          </Button>
        </form>
      ) : (
        <Link
          href={`/login?callbackUrl=${encodeURIComponent(`/problems/${questionId}`)}`}
          className="inline-flex w-full items-center justify-center rounded-md bg-accent px-4 py-2 text-sm font-medium !text-white hover:bg-accent/90"
        >
          Daxil olun və həll edin
        </Link>
      )}
      {result && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-sm ${
            result.type === "success"
              ? "border-success/20 bg-success/5 text-success"
              : "border-destructive/20 bg-destructive/5 text-destructive"
          }`}
        >
          {result.message}
        </div>
      )}
      {isSolved && (
        <p
          role="status"
          className="flex items-center gap-2 border-t border-success/20 pt-3 text-sm font-medium text-success"
        >
          <span aria-hidden="true">✓</span>
          Bu məsələni həll etmisiniz.
        </p>
      )}
    </div>
  )
}
