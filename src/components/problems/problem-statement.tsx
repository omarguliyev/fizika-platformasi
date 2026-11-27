"use client"

import type { ReactNode } from "react"
import { MathRenderer } from "@/components/MathRenderer"

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const expression = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|`[^`]+`)/g
  const parts: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let index = 0

  while ((match = expression.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }

    const token = match[0]
    if (token.startsWith("`")) {
      parts.push(
        <code
          key={`${keyPrefix}-${index}`}
          className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
      )
    } else {
      const isDisplayMath = token.startsWith("$$")
      parts.push(
        <MathRenderer
          key={`${keyPrefix}-${index}`}
          inline={!isDisplayMath}
          className="max-w-full"
        >
          {token.slice(isDisplayMath ? 2 : 1, isDisplayMath ? -2 : -1)}
        </MathRenderer>,
      )
    }

    lastIndex = match.index + token.length
    index += 1
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex))
  return parts
}

function splitTableRow(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim())
}

function isTableDivider(line: string) {
  const cells = splitTableRow(line)
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function isBlockStart(lines: string[], index: number) {
  const line = lines[index]
  return (
    /^#{1,6}\s+/.test(line) ||
    /^```/.test(line) ||
    /^\s*([-*+])\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line) ||
    /^>\s?/.test(line) ||
    (line.includes("|") && Boolean(lines[index + 1]) && isTableDivider(lines[index + 1]))
  )
}

export function ProblemStatement({ statement }: { statement: string }) {
  const lines = statement.replace(/\r\n?/g, "\n").split("\n")
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    if (!line.trim()) {
      index += 1
      continue
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading) {
      const level = heading[1].length
      const content = renderInline(heading[2], `heading-${index}`)
      const headingClasses = "font-semibold leading-snug text-foreground"
      const sizes = ["", "text-2xl", "text-xl", "text-lg", "text-base", "text-sm", "text-sm"]
      const className = `${headingClasses} ${sizes[level]}`
      const key = `heading-${index}`
      if (level === 1) blocks.push(<h1 key={key} className={className}>{content}</h1>)
      else if (level === 2) blocks.push(<h2 key={key} className={className}>{content}</h2>)
      else if (level === 3) blocks.push(<h3 key={key} className={className}>{content}</h3>)
      else if (level === 4) blocks.push(<h4 key={key} className={className}>{content}</h4>)
      else if (level === 5) blocks.push(<h5 key={key} className={className}>{content}</h5>)
      else blocks.push(<h6 key={key} className={className}>{content}</h6>)
      index += 1
      continue
    }

    if (/^```/.test(line)) {
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !/^```/.test(lines[index])) {
        codeLines.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push(
        <pre
          key={`code-${index}`}
          className="max-w-full overflow-x-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-sm leading-relaxed"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      )
      continue
    }

    if (line.includes("|") && lines[index + 1] && isTableDivider(lines[index + 1])) {
      const headers = splitTableRow(line)
      index += 2
      const rows: string[][] = []
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]))
        index += 1
      }
      blocks.push(
        <div key={`table-${index}`} className="max-w-full overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-surface-muted">
              <tr>
                {headers.map((header, cellIndex) => (
                  <th key={cellIndex} className="border border-border px-3 py-2 font-semibold">
                    {renderInline(header, `table-head-${index}-${cellIndex}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {headers.map((_, cellIndex) => (
                    <td key={cellIndex} className="border border-border px-3 py-2 align-top">
                      {renderInline(row[cellIndex] ?? "", `table-${index}-${rowIndex}-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    if (/^\s*([-*+])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line)
      const items: string[] = []
      while (index < lines.length) {
        const itemMatch = ordered
          ? /^\s*\d+[.)]\s+(.+)$/.exec(lines[index])
          : /^\s*[-*+]\s+(.+)$/.exec(lines[index])
        if (!itemMatch) break
        items.push(itemMatch[1])
        index += 1
      }
      const List = ordered ? "ol" : "ul"
      blocks.push(
        <List
          key={`list-${index}`}
          className={`space-y-1 pl-6 ${ordered ? "list-decimal" : "list-disc"}`}
        >
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `list-${index}-${itemIndex}`)}</li>
          ))}
        </List>,
      )
      continue
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = []
      while (index < lines.length && /^>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^>\s?/, ""))
        index += 1
      }
      blocks.push(
        <blockquote
          key={`quote-${index}`}
          className="border-l-2 border-accent pl-4 text-muted-foreground"
        >
          {quote.map((text, quoteIndex) => (
            <p key={quoteIndex}>{renderInline(text, `quote-${index}-${quoteIndex}`)}</p>
          ))}
        </blockquote>,
      )
      continue
    }

    const paragraph: string[] = [line]
    index += 1
    while (
      index < lines.length &&
      lines[index].trim() &&
      !isBlockStart(lines, index)
    ) {
      paragraph.push(lines[index])
      index += 1
    }
    const content = paragraph.join(" ")
    const displayMath = /^\$\$([\s\S]+)\$\$$/.exec(content.trim())
    blocks.push(
      displayMath ? (
        <div key={`math-${index}`} className="max-w-full overflow-x-auto py-1">
          <MathRenderer inline={false}>{displayMath[1]}</MathRenderer>
        </div>
      ) : (
        <p key={`paragraph-${index}`} className="leading-7 text-foreground">
          {renderInline(content, `paragraph-${index}`)}
        </p>
      ),
    )
  }

  return <div className="problem-statement min-w-0 space-y-4">{blocks}</div>
}
