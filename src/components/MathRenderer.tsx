"use client"

import * as React from "react"
import { renderToString } from "katex"
import "katex/dist/katex.min.css"

interface MathRendererProps {
  children: string
  inline?: boolean
  className?: string
}

export function MathRenderer({
  children,
  inline = false,
  className,
}: MathRendererProps) {
  const [html, setHtml] = React.useState<string | null>(null)
  const [error, setError] = React.useState<Error | null>(null)

  React.useEffect(() => {
    try {
      const markup = renderToString(children, {
        throwOnError: false,
        displayMode: !inline,
      })
      setHtml(markup)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)))
      setHtml(null)
    }
  }, [children, inline])

  if (error) {
    return (
      <span
        className={cn("text-xs text-destructive font-mono", className)}
        title="Mətn musiqi rədd edilib"
      >
        {children}
      </span>
    )
  }

  if (!html) return null

  return (
    <span
      className={cn("katex", inline ? "katex-inline" : "katex-block", className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

function cn(...classes: (string | undefined | null | boolean)[]) {
  return classes.filter(Boolean).join(" ")
}
