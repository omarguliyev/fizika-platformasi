import { ComputeEngine } from "@cortex-js/compute-engine"

export type MathGradingMode = "symbolic" | "numeric"

const computeEngine = new ComputeEngine()
const SAFE_OPERATORS = new Set([
  "Abs",
  "Add",
  "Cos",
  "Divide",
  "Exp",
  "Delimiter",
  "InvisibleOperator",
  "Ln",
  "Log",
  "Multiply",
  "Negate",
  "Pi",
  "Power",
  "Rational",
  "Sin",
  "Sqrt",
  "Subtract",
  "Tan",
])
const MAX_EXPRESSION_LENGTH = 2000
const MAX_EXPRESSION_NODES = 160
const MAX_EXPRESSION_DEPTH = 24
const MAX_POWER = 16

function isSafeMathJson(value: unknown, depth = 0, budget = { nodes: 0 }): boolean {
  budget.nodes += 1
  if (budget.nodes > MAX_EXPRESSION_NODES || depth > MAX_EXPRESSION_DEPTH) return false

  if (typeof value === "number") return Number.isFinite(value) && Math.abs(value) <= 1e50
  if (typeof value === "string") return /^[\p{L}][\p{L}\p{N}_]*$/u.test(value)
  if (!Array.isArray(value) || typeof value[0] !== "string" || !SAFE_OPERATORS.has(value[0])) {
    return false
  }

  if (value[0] === "Power") {
    const exponent = value[2]
    if (typeof exponent !== "number" || Math.abs(exponent) > MAX_POWER) return false
  }

  return value.slice(1).every((item) => isSafeMathJson(item, depth + 1, budget))
}

function parseMathExpression(value: string) {
  const expression = value.trim()
  if (
    expression.length === 0 ||
    expression.length > MAX_EXPRESSION_LENGTH ||
    /\d{64,}/.test(expression)
  ) {
    return null
  }

  try {
    const parsed = computeEngine.parse(expression, { form: "raw" })
    if (!parsed.isValid || !isSafeMathJson(parsed.json)) return null

    const canonical = parsed.canonical
    return canonical.isValid && isSafeMathJson(canonical.json) ? canonical : null
  } catch {
    return null
  }
}

export function isMathExpressionValid(value: string) {
  return parseMathExpression(value) !== null
}

function getFiniteNumericValue(expression: ReturnType<typeof parseMathExpression>) {
  if (!expression) return null
  const value = expression.evaluate().valueOf()
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

export function isMathExpressionCorrect(
  answer: string,
  acceptedAnswers: string,
  mode: MathGradingMode,
  tolerance: number | null,
) {
  const submitted = parseMathExpression(answer)
  if (!submitted) return false

  const acceptedExpressions = acceptedAnswers
    .split(/\r?\n/)
    .map(parseMathExpression)
    .filter((expression) => expression !== null)
  if (!acceptedExpressions.length) return false

  if (mode === "numeric") {
    const submittedValue = getFiniteNumericValue(submitted)
    if (submittedValue === null) return false

    return acceptedExpressions.some((accepted) => {
      const acceptedValue = getFiniteNumericValue(accepted)
      return acceptedValue !== null &&
        Math.abs(submittedValue - acceptedValue) <= (tolerance ?? 0)
    })
  }

  return acceptedExpressions.some(
    (accepted) => submitted.isSame(accepted) || submitted.is(accepted, 0),
  )
}
