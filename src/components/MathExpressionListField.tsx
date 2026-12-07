"use client"

import { MathExpressionField } from "@/components/MathExpressionField"

type Props = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}

export function MathExpressionListField({
  id,
  label,
  value,
  onChange,
  disabled = false,
}: Props) {
  const expressions = value.split(/\r?\n/)

  function updateExpression(index: number, expression: string) {
    const next = [...expressions]
    next[index] = expression
    onChange(next.join("\n"))
  }

  function removeExpression(index: number) {
    const next = expressions.filter((_, expressionIndex) => expressionIndex !== index)
    onChange(next.length ? next.join("\n") : "")
  }

  return (
    <div className="space-y-2">
      {expressions.map((expression, index) => (
        <div key={`${id}-${index}`} className="flex items-start gap-2">
          <MathExpressionField
            id={index === 0 ? id : `${id}-${index}`}
            label={`${label} ${index + 1}`}
            value={expression}
            onChange={(nextExpression) => updateExpression(index, nextExpression)}
            disabled={disabled}
            className="min-w-0 flex-1"
          />
          {expressions.length > 1 && (
            <button
              type="button"
              onClick={() => removeExpression(index)}
              disabled={disabled}
              aria-label={`Alternativ ifadə ${index + 1} silinsin`}
              className="mt-2 rounded-md border border-input px-2 py-1 text-sm text-muted-foreground hover:bg-accent/50 disabled:opacity-50"
            >
              ×
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...expressions, ""].join("\n"))}
        disabled={disabled}
        className="text-sm text-accent underline underline-offset-2 hover:text-accent/80 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Alternativ əlavə et
      </button>
    </div>
  )
}