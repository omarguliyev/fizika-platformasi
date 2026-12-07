const MATH_TEXT_START = "\\("
const MATH_TEXT_END = "\\)"

type ParsedMathText =
  | { type: "text"; value: string }
  | { type: "math"; expression: string }

export function encodeMathText(expression: string): string {
  return `${MATH_TEXT_START}${expression}${MATH_TEXT_END}`
}

export function parseMathText(value: string): ParsedMathText {
  if (
    value.startsWith(MATH_TEXT_START) &&
    value.endsWith(MATH_TEXT_END) &&
    value.length >= MATH_TEXT_START.length + MATH_TEXT_END.length
  ) {
    return {
      type: "math",
      expression: value.slice(MATH_TEXT_START.length, -MATH_TEXT_END.length),
    }
  }

  return { type: "text", value }
}

export function isMathText(value: string): boolean {
  return parseMathText(value).type === "math"
}

export function getMathTextExpression(value: string): string {
  const parsed = parseMathText(value)
  return parsed.type === "math" ? parsed.expression : ""
}

export function plainTextToMathExpression(value: string): string {
  const escaped = value.replace(/[\\{}&%$#_^~]/g, (character) => {
    const replacements: Record<string, string> = {
      "\\": "\\textbackslash{}",
      "{": "\\{",
      "}": "\\}",
      "&": "\\&",
      "%": "\\%",
      "$": "\\$",
      "#": "\\#",
      "_": "\\_",
      "^": "\\textasciicircum{}",
      "~": "\\textasciitilde{}",
    }

    return replacements[character]
  })
  return escaped ? `\\text{${escaped}}` : ""
}

export function mathExpressionToPlainText(expression: string): string {
  const match = /^\\text\{([\s\S]*)\}$/.exec(expression)
  if (!match) return expression

  return match[1]
    .replace(/\\textbackslash\{\}/g, "\\")
    .replace(/\\textasciicircum\{\}/g, "^")
    .replace(/\\textasciitilde\{\}/g, "~")
    .replace(/\\([{}&%$#_])/g, "$1")
}