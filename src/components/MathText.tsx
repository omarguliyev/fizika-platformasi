"use client"

import { MathRenderer } from "@/components/MathRenderer"
import { parseMathText } from "@/lib/math-text"

type Props = {
  text: string
  className?: string
}

export function MathText({ text, className }: Props) {
  const parsed = parseMathText(text)

  if (parsed.type === "text") {
    return <span className={className}>{parsed.value}</span>
  }

  return (
    <MathRenderer inline className={className}>
      {parsed.expression}
    </MathRenderer>
  )
}