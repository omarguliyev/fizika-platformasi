"use client"

import { useEffect, useRef, useState } from "react"
import type { MathfieldElement } from "mathlive"
import "mathlive/fonts.css"

type Props = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
}

export function MathExpressionField({
  id,
  label,
  value,
  onChange,
  disabled = false,
  className = "",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<MathfieldElement | null>(null)
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const disabledRef = useRef(disabled)
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState("")

  useEffect(() => {
    valueRef.current = value
  }, [value])

  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  useEffect(() => {
    disabledRef.current = disabled
    const field = fieldRef.current
    if (!field) return
    if (disabled) field.setAttribute("read-only", "")
    else field.removeAttribute("read-only")
  }, [disabled])

  useEffect(() => {
    let disposed = false
    let field: MathfieldElement | null = null

    void import("mathlive")
      .then(() => {
        if (disposed || !containerRef.current) return

        field = document.createElement("math-field") as MathfieldElement
        field.value = valueRef.current
        field.mathVirtualKeyboardPolicy = "auto"
        // Keep typed words in math mode so shortcuts such as "sqrt" can complete.
        field.smartMode = false
        field.smartFence = true
        field.smartSuperscript = true
        field.id = id
        field.setAttribute("aria-label", label)
        field.setAttribute("letter-shape-style", "tex")
        field.className = "block w-full bg-transparent px-3 py-2 text-base text-foreground outline-none"
        field.style.minHeight = "2.75rem"
        if (disabledRef.current) field.setAttribute("read-only", "")
        field.addEventListener("input", handleInput)

        containerRef.current.append(field)
        fieldRef.current = field
        setReady(true)
      })
      .catch(() => {
        if (!disposed) setLoadError("Riyazi redaktor yüklənmədi. Səhifəni yeniləyin.")
      })

    function handleInput(event: Event) {
      const target = event.currentTarget as MathfieldElement
      valueRef.current = target.value
      onChangeRef.current(target.value)
    }

    return () => {
      disposed = true
      field?.removeEventListener("input", handleInput)
      field?.remove()
      if (fieldRef.current === field) fieldRef.current = null
    }
  }, [id, label])

  useEffect(() => {
    const field = fieldRef.current
    if (field && field.value !== value) field.value = value
  }, [value])

  return (
    <div className={className}>
      <div
        ref={containerRef}
        aria-busy={!loadError && !ready}
        className="min-h-11 w-full rounded-md border border-input bg-background transition-colors focus-within:border-ring focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
      />
      {loadError ? (
        <p role="alert" className="text-sm text-destructive">{loadError}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Məsələn: sqrt9, cbrt8, x^2, 1/2, 2*3. Yazdıqca düstur avtomatik formatlanır.
        </p>
      )}
    </div>
  )
}
