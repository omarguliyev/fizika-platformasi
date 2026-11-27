import type { CSSProperties, ReactNode } from "react"
import {
  isSafeMessageHref,
  parseMessageDocument,
  validateMessageDocument,
  type MessageMark,
  type MessageNode,
} from "@/lib/messages"

type MessageBodyProps = {
  content: unknown
  notificationId: string
  className?: string
}

function textAlignment(value: unknown): CSSProperties["textAlign"] | undefined {
  if (
    value === "left" ||
    value === "center" ||
    value === "right" ||
    value === "justify"
  ) {
    return value
  }
  return undefined
}

function renderText(
  text: string,
  marks: MessageMark[] | undefined,
  key: string,
): ReactNode {
  let node: ReactNode = text
  for (const mark of [...(marks ?? [])].reverse()) {
    switch (mark.type) {
      case "bold":
        node = <strong key={`${key}-bold`}>{node}</strong>
        break
      case "italic":
        node = <em key={`${key}-italic`}>{node}</em>
        break
      case "underline":
        node = <u key={`${key}-underline`}>{node}</u>
        break
      case "strike":
        node = <s key={`${key}-strike`}>{node}</s>
        break
      case "code":
        node = (
          <code
            key={`${key}-code`}
            className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.9em]"
          >
            {node}
          </code>
        )
        break
      case "link": {
        const href = mark.attrs?.href
        if (href && isSafeMessageHref(href)) {
          const external = /^https?:\/\//i.test(href)
          node = (
            <a
              key={`${key}-link`}
              href={href}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer nofollow" : undefined}
              className="text-accent underline underline-offset-2"
            >
              {node}
            </a>
          )
        }
        break
      }
    }
  }
  return <span key={key}>{node}</span>
}

function renderNode(
  node: MessageNode,
  notificationId: string,
  key: string,
): ReactNode {
  const children = (node.content ?? []).map((child, index) =>
    renderNode(child, notificationId, `${key}-${index}`),
  )

  switch (node.type) {
    case "text":
      return renderText(node.text ?? "", node.marks, key)
    case "doc":
      return <>{children}</>
    case "paragraph":
      return (
        <p
          key={key}
          className="my-4 whitespace-pre-wrap break-words leading-7 first:mt-0 last:mb-0"
          style={{ textAlign: textAlignment(node.attrs?.textAlign) }}
        >
          {children}
        </p>
      )
    case "heading": {
      const level = node.attrs?.level
      const headingStyles: Record<number, { tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"; className: string }> = {
        1: { tag: "h1", className: "mb-4 mt-8 text-3xl font-bold tracking-tight first:mt-0" },
        2: { tag: "h2", className: "mb-3 mt-7 text-2xl font-semibold tracking-tight first:mt-0" },
        3: { tag: "h3", className: "mb-2 mt-6 text-xl font-semibold first:mt-0" },
        4: { tag: "h4", className: "mb-2 mt-5 text-lg font-semibold first:mt-0" },
        5: { tag: "h5", className: "mb-2 mt-4 text-base font-semibold first:mt-0" },
        6: { tag: "h6", className: "mb-2 mt-4 text-sm font-semibold first:mt-0" },
      }
      const heading = typeof level === "number" ? headingStyles[level] : undefined
      if (!heading) return null
      const style = { textAlign: textAlignment(node.attrs?.textAlign) }
      const Heading = heading.tag
      return (
        <Heading key={key} className={heading.className} style={style}>
          {children}
        </Heading>
      )
    }
    case "bulletList":
      return <ul key={key} className="my-4 list-disc space-y-1 pl-6">{children}</ul>
    case "orderedList":
      return (
        <ol
          key={key}
          className="my-4 list-decimal space-y-1 pl-6"
          start={typeof node.attrs?.start === "number" ? node.attrs.start : undefined}
        >
          {children}
        </ol>
      )
    case "listItem":
      return <li key={key} className="pl-1 leading-7">{children}</li>
    case "blockquote":
      return (
        <blockquote
          key={key}
          className="my-5 border-l-4 border-accent/40 pl-4 text-muted-foreground"
        >
          {children}
        </blockquote>
      )
    case "horizontalRule":
      return <hr key={key} className="my-8 border-input" />
    case "hardBreak":
      return <br key={key} />
    case "messageImage": {
      const path = node.attrs?.path
      if (typeof path !== "string" || !path.startsWith(`${notificationId}/`)) return null
      const alt = typeof node.attrs?.alt === "string" ? node.attrs.alt : ""
      const caption = typeof node.attrs?.caption === "string" ? node.attrs.caption : ""
      const width =
        typeof node.attrs?.width === "number"
          ? Math.min(Math.max(node.attrs.width, 25), 100)
          : 100
      return (
        <figure key={key} className="my-6" style={{ width: `${width}%`, maxWidth: "100%" }}>
          <img
            src={`/api/notifications/${notificationId}/image?path=${encodeURIComponent(path)}`}
            alt={alt}
            loading="lazy"
            decoding="async"
            className="h-auto max-w-full rounded-lg border border-input object-contain"
          />
          {caption && (
            <figcaption className="mt-2 text-center text-sm text-muted-foreground">
              {caption}
            </figcaption>
          )}
        </figure>
      )
    }
    default:
      return null
  }
}

export function MessageBody({
  content,
  notificationId,
  className,
}: MessageBodyProps) {
  const document =
    typeof content === "string"
      ? parseMessageDocument(content, notificationId)
      : validateMessageDocument(content, notificationId).document

  if (!document) {
    return (
      <div className={`whitespace-pre-wrap break-words leading-7 ${className ?? ""}`}>
        {typeof content === "string" ? content : "Mesaj məzmunu göstərilə bilmədi."}
      </div>
    )
  }

  return (
    <div className={`message-content break-words ${className ?? ""}`}>
      {renderNode(document, notificationId, "message")}
    </div>
  )
}
