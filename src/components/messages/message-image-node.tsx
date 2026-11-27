"use client"

import { Node, mergeAttributes } from "@tiptap/core"
import { ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from "@tiptap/react"
import { useState } from "react"

type MessageImageAttributes = {
  messageId: string | null
  path: string | null
  src: string | null
  alt: string
  caption: string
  width: number
  uploading: boolean
  uploadProgress: number
  uploadId: string | null
}

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"])
const MAX_IMAGE_SIZE = 5 * 1024 * 1024

export function validateMessageImageFile(file: File): string | null {
  if (!IMAGE_TYPES.has(file.type)) {
    return "Yalnız JPEG, PNG, GIF və WebP şəkilləri yükləmək olar."
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return "Şəklin ölçüsü 5 MB-dan çox ola bilməz."
  }
  if (file.size === 0) return "Şəkil faylı boşdur."
  return null
}

export function uploadInlineMessageImage(
  file: File,
  messageId: string,
  onProgress: (progress: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const formData = new FormData()
    formData.set("messageId", messageId)
    formData.set("file", file)

    const request = new XMLHttpRequest()
    request.open("POST", "/api/admin/messages/images")
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)))
      }
    }
    request.onerror = () => reject(new Error("Şəkli yükləmək olmadı. Bağlantını yoxlayın."))
    request.onload = () => {
      let result: { path?: unknown; error?: unknown } = {}
      try {
        result = JSON.parse(request.responseText) as typeof result
      } catch {
        reject(new Error("Şəkil serverindən düzgün cavab alınmadı."))
        return
      }
      if (request.status < 200 || request.status >= 300) {
        reject(
          new Error(
            typeof result.error === "string"
              ? result.error
              : "Şəkli yükləmək olmadı.",
          ),
        )
        return
      }
      if (typeof result.path !== "string") {
        reject(new Error("Yüklənmiş şəklin ünvanı alınmadı."))
        return
      }
      onProgress(100)
      resolve(result.path)
    }
    request.send(formData)
  })
}

export async function removeInlineMessageImage(
  messageId: string,
  path: string,
): Promise<void> {
  const response = await fetch("/api/admin/messages/images", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messageId, path }),
  })
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as
      | { error?: unknown }
      | null
    throw new Error(
      typeof result?.error === "string" ? result.error : "Şəkli silmək olmadı.",
    )
  }
}

function imageSource(attributes: MessageImageAttributes): string | null {
  if (attributes.path && attributes.messageId) {
    return `/api/notifications/${attributes.messageId}/image?path=${encodeURIComponent(attributes.path)}`
  }
  return attributes.src
}

function MessageImageView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const attributes = node.attrs as MessageImageAttributes
  const [alt, setAlt] = useState(attributes.alt ?? "")
  const [caption, setCaption] = useState(attributes.caption ?? "")
  const [error, setError] = useState("")
  const source = imageSource(attributes)

  async function replaceImage(file: File | undefined) {
    if (!file) return
    const fileError = validateMessageImageFile(file)
    if (fileError) {
      setError(fileError)
      return
    }
    if (!attributes.messageId) {
      setError("Mesaj identifikatoru tapılmadı. Şəkli yenidən daxil edin.")
      return
    }

    setError("")
    updateAttributes({ uploading: true, uploadProgress: 0 })
    try {
      const path = await uploadInlineMessageImage(
        file,
        attributes.messageId,
        (uploadProgress) => updateAttributes({ uploadProgress }),
      )
      updateAttributes({
        path,
        src: null,
        uploading: false,
        uploadProgress: 100,
      })
    } catch (uploadError) {
      updateAttributes({ uploading: false, uploadProgress: 0 })
      setError(
        uploadError instanceof Error ? uploadError.message : "Şəkli yükləmək olmadı.",
      )
    }
  }

  async function removeImage() {
    if (attributes.uploading) return
    deleteNode()
  }

  return (
    <NodeViewWrapper
      as="figure"
      className="my-5 rounded-lg border border-input bg-background p-3"
      style={{ width: `${Math.min(Math.max(attributes.width || 100, 25), 100)}%` }}
    >
      {source ? (
        <img
          src={source}
          alt={attributes.alt ?? ""}
          className="mx-auto h-auto max-w-full rounded-md"
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="flex min-h-32 items-center justify-center rounded-md bg-muted text-sm text-muted-foreground">
          Şəkil hazır deyil
        </div>
      )}
      {caption && (
        <figcaption className="mt-2 text-center text-sm text-muted-foreground">
          {caption}
        </figcaption>
      )}
      {attributes.uploading && (
        <div className="mt-3" role="status" aria-live="polite">
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span>Şəkil yüklənir...</span>
            <span>{attributes.uploadProgress}%</span>
          </div>
          <progress
            className="h-2 w-full accent-accent"
            max={100}
            value={attributes.uploadProgress}
          />
        </div>
      )}
      {selected && (
        <div
          contentEditable={false}
          className="mt-3 grid gap-2 border-t border-input pt-3 sm:grid-cols-2"
        >
          <label className="grid gap-1 text-xs text-muted-foreground">
            Alternativ mətn
            <input
              value={alt}
              maxLength={300}
              onChange={(event) => setAlt(event.target.value)}
              onBlur={() => updateAttributes({ alt })}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            Şəkil başlığı
            <input
              value={caption}
              maxLength={500}
              onChange={(event) => setCaption(event.target.value)}
              onBlur={() => updateAttributes({ caption })}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            En: {attributes.width}%
            <input
              type="range"
              min={25}
              max={100}
              step={5}
              value={attributes.width}
              onChange={(event) =>
                updateAttributes({ width: Number(event.target.value) })
              }
            />
          </label>
          <div className="flex items-end gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-input px-3 text-xs font-medium text-foreground hover:bg-surface-muted">
              Əvəz et
              <input
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="sr-only"
                disabled={attributes.uploading}
                onChange={(event) => {
                  void replaceImage(event.currentTarget.files?.[0])
                  event.currentTarget.value = ""
                }}
              />
            </label>
            <button
              type="button"
              className="h-9 rounded-md border border-destructive/40 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
              disabled={attributes.uploading}
              onClick={() => void removeImage()}
            >
              Sil
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </NodeViewWrapper>
  )
}

export const MessageImageExtension = Node.create({
  name: "messageImage",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      messageId: { default: null, rendered: false },
      path: { default: null, rendered: false },
      src: { default: null, rendered: false },
      alt: { default: "" },
      caption: { default: "" },
      width: { default: 100 },
      uploading: { default: false, rendered: false },
      uploadProgress: { default: 0, rendered: false },
      uploadId: { default: null, rendered: false },
    }
  },

  parseHTML() {
    return [{ tag: "figure[data-message-image]" }]
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "figure",
      mergeAttributes(HTMLAttributes, { "data-message-image": "true" }),
      ["img", { src: HTMLAttributes.src, alt: HTMLAttributes.alt }],
    ]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MessageImageView)
  },
})
