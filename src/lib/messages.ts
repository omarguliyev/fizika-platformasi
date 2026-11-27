export type MessageMark = {
  type: "bold" | "italic" | "underline" | "strike" | "code" | "link"
  attrs?: { href?: string }
}

export type MessageNode = {
  type: string
  text?: string
  attrs?: Record<string, string | number | null>
  marks?: MessageMark[]
  content?: MessageNode[]
}

export type MessageDocument = {
  type: "doc"
  content: MessageNode[]
}

const MESSAGE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const IMAGE_PATH_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|gif|webp)$/i
const MAX_NODES = 1500
const MAX_TEXT_LENGTH = 50000
const MAX_IMAGES = 20

type ValidationState = {
  nodeCount: number
  textLength: number
  imageCount: number
}

export function isValidMessageId(value: string): boolean {
  return MESSAGE_ID_PATTERN.test(value)
}

export function isSafeMessageHref(value: string): boolean {
  const href = value.trim()
  if (!href || /[\u0000-\u001f\\]/.test(href)) return false
  if (href.startsWith("#") || href.startsWith("?")) return true
  if (href.startsWith("/") && !href.startsWith("//")) return true

  try {
    const url = new URL(href)
    return ["http:", "https:", "mailto:"].includes(url.protocol)
  } catch {
    return false
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeTextNode(
  node: Record<string, unknown>,
  state: ValidationState,
): MessageNode | null {
  if (typeof node.text !== "string") return null
  state.textLength += node.text.length
  if (state.textLength > MAX_TEXT_LENGTH) return null

  const marks: MessageMark[] = []
  if (node.marks !== undefined) {
    if (!Array.isArray(node.marks)) return null
    for (const markValue of node.marks) {
      if (!isRecord(markValue) || typeof markValue.type !== "string") return null
      if (
        markValue.type === "bold" ||
        markValue.type === "italic" ||
        markValue.type === "underline" ||
        markValue.type === "strike" ||
        markValue.type === "code"
      ) {
        marks.push({ type: markValue.type })
      } else if (markValue.type === "link") {
        const attrs = isRecord(markValue.attrs) ? markValue.attrs : {}
        if (typeof attrs.href !== "string" || !isSafeMessageHref(attrs.href)) {
          return null
        }
        marks.push({ type: "link", attrs: { href: attrs.href.trim() } })
      } else {
        return null
      }
    }
  }

  return { type: "text", text: node.text, ...(marks.length ? { marks } : {}) }
}

function normalizeNode(
  value: unknown,
  notificationId: string,
  state: ValidationState,
  depth: number,
): MessageNode | null {
  if (!isRecord(value) || typeof value.type !== "string" || depth > 20) return null
  state.nodeCount += 1
  if (state.nodeCount > MAX_NODES) return null

  if (value.type === "text") return normalizeTextNode(value, state)
  if (value.type === "messageImage") {
    const attrs = isRecord(value.attrs) ? value.attrs : {}
    const path = attrs.path
    const alt = attrs.alt
    const caption = attrs.caption
    const width = attrs.width
    state.imageCount += 1
    if (
      state.imageCount > MAX_IMAGES ||
      attrs.uploading === true ||
      (typeof attrs.src === "string" && attrs.src.length > 0) ||
      typeof path !== "string" ||
      !IMAGE_PATH_PATTERN.test(path) ||
      !path.startsWith(`${notificationId}/`) ||
      (alt !== undefined && alt !== null && (typeof alt !== "string" || alt.length > 300)) ||
      (caption !== undefined &&
        caption !== null &&
        (typeof caption !== "string" || caption.length > 500)) ||
      (width !== undefined &&
        width !== null &&
        (typeof width !== "number" || !Number.isInteger(width) || width < 25 || width > 100))
    ) {
      return null
    }
    return {
      type: "messageImage",
      attrs: {
        path,
        alt: typeof alt === "string" ? alt : "",
        caption: typeof caption === "string" ? caption : "",
        width: typeof width === "number" ? width : 100,
      },
    }
  }

  const allowedTypes = new Set([
    "doc",
    "paragraph",
    "heading",
    "bulletList",
    "orderedList",
    "listItem",
    "blockquote",
    "horizontalRule",
    "hardBreak",
  ])
  if (!allowedTypes.has(value.type)) return null

  const attrs: Record<string, string | number | null> = {}
  if (value.type === "heading") {
    const sourceAttrs = isRecord(value.attrs) ? value.attrs : {}
    const level = sourceAttrs.level
    if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 6) {
      return null
    }
    attrs.level = level
    if (sourceAttrs.textAlign !== undefined && sourceAttrs.textAlign !== null) {
      if (
        typeof sourceAttrs.textAlign !== "string" ||
        !["left", "center", "right", "justify"].includes(sourceAttrs.textAlign)
      ) {
        return null
      }
      attrs.textAlign = sourceAttrs.textAlign
    }
  } else if (value.type === "paragraph" && isRecord(value.attrs)) {
    const textAlign = value.attrs.textAlign
    if (textAlign !== undefined && textAlign !== null) {
      if (
        typeof textAlign !== "string" ||
        !["left", "center", "right", "justify"].includes(textAlign)
      ) {
        return null
      }
      attrs.textAlign = textAlign
    }
  } else if (value.type === "orderedList" && isRecord(value.attrs)) {
    const start = value.attrs.start
    if (start !== undefined && start !== null) {
      if (typeof start !== "number" || !Number.isInteger(start) || start < 1 || start > 10000) {
        return null
      }
      attrs.start = start
    }
  }

  if (value.type === "horizontalRule" || value.type === "hardBreak") {
    return { type: value.type }
  }

  const optionalTextBlock = value.type === "paragraph" || value.type === "heading"
  if (
    (value.content !== undefined && !Array.isArray(value.content)) ||
    (value.content === undefined && !optionalTextBlock)
  ) {
    return null
  }
  const sourceContent = Array.isArray(value.content) ? value.content : []
  const content: MessageNode[] = []
  for (const child of sourceContent) {
    const normalized = normalizeNode(child, notificationId, state, depth + 1)
    if (!normalized) return null
    content.push(normalized)
  }

  return {
    type: value.type,
    ...(Object.keys(attrs).length ? { attrs } : {}),
    ...(content.length ? { content } : {}),
  }
}

export function plainTextMessageDocument(text: string): MessageDocument {
  const paragraphs = text.trim().split(/\n{2,}/)
  return {
    type: "doc",
    content: paragraphs.map((paragraph) => ({
      type: "paragraph",
      content: paragraph
        .split("\n")
        .flatMap((line, index) =>
          index === 0
            ? [{ type: "text", text: line }]
            : [{ type: "hardBreak" }, { type: "text", text: line }],
        ),
    })),
  }
}

export function validateMessageDocument(
  input: unknown,
  notificationId: string,
): { document: MessageDocument | null; error: string | null } {
  if (!isValidMessageId(notificationId)) {
    return { document: null, error: "Mesaj identifikatoru düzgün deyil." }
  }

  let value = input
  if (typeof value === "string") {
    const plainText = value
    try {
      value = JSON.parse(value) as unknown
    } catch {
      value = plainTextMessageDocument(plainText)
    }
  }

  if (!isRecord(value) || value.type !== "doc" || !Array.isArray(value.content)) {
    return { document: null, error: "Mesajın formatı düzgün deyil." }
  }

  const state: ValidationState = { nodeCount: 0, textLength: 0, imageCount: 0 }
  const normalized = normalizeNode(value, notificationId, state, 0)
  if (!normalized || normalized.type !== "doc") {
    return { document: null, error: "Mesaj formatı və ya şəkil istinadı düzgün deyil." }
  }
  const document: MessageDocument = {
    type: "doc",
    content: normalized.content ?? [],
  }
  if (JSON.stringify(document).length > 150000) {
    return { document: null, error: "Mesajın ölçüsü həddindən artıq böyükdür." }
  }
  if (!hasMessageContent(document)) {
    return { document: null, error: "Mesaj mətni boş ola bilməz." }
  }

  return { document, error: null }
}

export function parseMessageDocument(
  content: string,
  notificationId?: string,
): MessageDocument | null {
  try {
    const parsed: unknown = JSON.parse(content)
    if (!isRecord(parsed) || parsed.type !== "doc" || !Array.isArray(parsed.content)) {
      return null
    }
    const id = notificationId ?? "00000000-0000-0000-0000-000000000000"
    const result = validateMessageDocument(parsed, id)
    return result.document
  } catch {
    return null
  }
}

function collectText(node: MessageNode, chunks: string[]): void {
  if (node.type === "text" && typeof node.text === "string") chunks.push(node.text)
  if (node.type === "messageImage") {
    const attrs = node.attrs ?? {}
    const imageText = [attrs.caption, attrs.alt]
      .filter((value): value is string => typeof value === "string")
      .join(" ")
    if (imageText) chunks.push(imageText)
  }
  for (const child of node.content ?? []) collectText(child, chunks)
}

export function messagePreview(
  content: string,
  notificationId?: string,
  limit = 240,
): string {
  const document = parseMessageDocument(content, notificationId)
  if (document) {
    const chunks: string[] = []
    collectText(document, chunks)
    const preview = chunks.join(" ").replace(/\s+/g, " ").trim()
    if (!preview && documentContainsImage(document)) return "Şəkilli mesaj"
    return preview.slice(0, limit)
  }
  return content.replace(/\s+/g, " ").trim().slice(0, limit)
}

export function messageImagePaths(document: MessageDocument): string[] {
  const paths = new Set<string>()
  const visit = (node: MessageNode) => {
    if (node.type === "messageImage" && typeof node.attrs?.path === "string") {
      paths.add(node.attrs.path)
    }
    node.content?.forEach(visit)
  }
  document.content.forEach(visit)
  return [...paths]
}

function hasMessageContent(document: MessageDocument): boolean {
  const chunks: string[] = []
  collectText(document, chunks)
  return chunks.some((chunk) => chunk.trim().length > 0) || documentContainsImage(document)
}

function documentContainsImage(node: MessageNode): boolean {
  return (
    node.type === "messageImage" ||
    (node.content ?? []).some((child) => documentContainsImage(child))
  )
}
