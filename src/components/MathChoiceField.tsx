"use client"

import type { KeyboardEvent } from "react"
import { useState } from "react"

import { MathExpressionField } from "@/components/MathExpressionField"
import { Input } from "@/components/ui/input"
import {
  encodeMathText,
  getMathTextExpression,
  isMathText,
  mathExpressionToPlainText,
  plainTextToMathExpression,
} from "@/lib/math-text"

type Props = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
  placeholder?: string
  disabled?: boolean
  maxLength?: number
  className?: string
}

export function MathChoiceField({
  id,
  label,
  value,
  onChange,
  onKeyDown,
  placeholder,
  disabled = false,
  maxLength,
  className = "",
}: Props) {
  const [emptyMathMode, setEmptyMathMode] = useState(false)
  const mathMode = isMathText(value) || emptyMathMode
  const expression = getMathTextExpression(value)

  function toggleMode() {
    if (mathMode) {
      setEmptyMathMode(false)
      onChange(mathExpressionToPlainText(expression))
      return
    }

    if (!value.trim()) {
      setEmptyMathMode(true)
      return
    }

    onChange(encodeMathText(plainTextToMathExpression(value)))
  }

  return (
    <div className={`min-w-0 ${className}`}>
      {mathMode ? (
        <MathExpressionField
          id={id}
          label={label}
          value={expression}
          onChange={(nextExpression) => {
            if (nextExpression.trim()) {
              setEmptyMathMode(false)
              onChange(encodeMathText(nextExpression))
            } else {
              setEmptyMathMode(true)
              onChange("")
            }
          }}
          disabled={disabled}
          className="w-full"
        />
      ) : (
        <Input
          id={id}
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          maxLength={maxLength}
          className="w-full"
        />
      )}
      <button
        type="button"
        aria-pressed={mathMode}
        onClick={toggleMode}
        disabled={disabled}
        className="mt-2 inline-flex min-h-8 items-center rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        {mathMode ? "Adi mətn formatına keç" : "Riyazi formatı aç"}
      </button>
    </div>
  )
}