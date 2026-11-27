"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { EditorContent, useEditor, useEditorState } from "@tiptap/react"
import type { JSONContent } from "@tiptap/core"
import type { Selection } from "@tiptap/pm/state"
import StarterKit from "@tiptap/starter-kit"
import Link from "@tiptap/extension-link"
import Placeholder from "@tiptap/extension-placeholder"
import TextAlign from "@tiptap/extension-text-align"
import Underline from "@tiptap/extension-underline"
import {
  MessageImageExtension,
  uploadInlineMessageImage,
  validateMessageImageFile,
} from "@/components/messages/message-image-node"
import { isSafeMessageHref } from "@/lib/messages"

type RichMessageEditorProps = {
  messageId: string
  value: JSONContent
  onChange: (content: JSONContent) => void
  disabled?: boolean
}

const EMPTY_DOCUMENT: JSONContent = { type: "doc", content: [{ type: "paragraph" }] }

export function RichMessageEditor({
  messageId,
  value,
  onChange,
  disabled = false,
}: RichMessageEditorProps) {
  const [uploadError, setUploadError] = useState("")
  const [uploadCount, setUploadCount] = useState(0)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const selectionBookmark = useRef<ReturnType<Selection["getBookmark"]> | null>(null)
  const objectUrls = useRef(new Set<string>())
  const editorRef = useRef<ReturnType<typeof useEditor>>(null)

  const updateImageById = useCallback(
    (
      uploadId: string,
      updates: Record<string, unknown> | null,
    ): { found: boolean; path: string | null } => {
      const editor = editorRef.current
      if (!editor) return { found: false, path: null }
      let foundPosition: number | null = null
      let foundPath: string | null = null

      editor.state.doc.descendants((node, position) => {
        if (
          node.type.name === "messageImage" &&
          node.attrs.uploadId === uploadId
        ) {
          foundPosition = position
          foundPath = typeof node.attrs.path === "string" ? node.attrs.path : null
          return false
        }
        return true
      })

      if (foundPosition === null) return { found: false, path: null }
      const node = editor.state.doc.nodeAt(foundPosition)
      if (!node) return { found: false, path: null }
      if (updates === null) {
        editor.view.dispatch(
          editor.state.tr.delete(foundPosition, foundPosition + node.nodeSize),
        )
      } else {
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(foundPosition, undefined, {
            ...node.attrs,
            ...updates,
          }),
        )
      }
      return { found: true, path: foundPath }
    },
    [],
  )

  const startImageUpload = useCallback(
    async (
      file: File,
      bookmark: ReturnType<Selection["getBookmark"]> | null = null,
    ) => {
      const editor = editorRef.current
      if (!editor) return
      const fileError = validateMessageImageFile(file)
      if (fileError) {
        setUploadError(fileError)
        return
      }

      setUploadError("")
      setUploadCount((count) => count + 1)
      const uploadId = crypto.randomUUID()
      const objectUrl = URL.createObjectURL(file)
      objectUrls.current.add(objectUrl)
      const imageNode = editor.schema.nodes.messageImage.create({
        messageId,
        path: null,
        src: objectUrl,
        alt: "",
        caption: "",
        width: 100,
        uploading: true,
        uploadProgress: 0,
        uploadId,
      })
      const currentSelection = bookmark
        ? bookmark.resolve(editor.state.doc)
        : editor.state.selection
      editor.view.dispatch(
        editor.state.tr
          .setSelection(currentSelection)
          .replaceSelectionWith(imageNode)
          .scrollIntoView(),
      )

      try {
        const path = await uploadInlineMessageImage(file, messageId, (progress) => {
          updateImageById(uploadId, { uploadProgress: progress })
        })
        const updated = updateImageById(uploadId, {
          path,
          src: null,
          uploading: false,
          uploadProgress: 100,
          uploadId: null,
        })
        if (!updated.found) {
          const response = await fetch("/api/admin/messages/images", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messageId, path }),
          })
          if (!response.ok) {
            setUploadError("Şəkil redaktordan silindi, amma yüklənmiş faylı təmizləmək olmadı.")
          }
        }
      } catch (error) {
        updateImageById(uploadId, null)
        setUploadError(
          error instanceof Error ? error.message : "Şəkli yükləmək olmadı.",
        )
      } finally {
        URL.revokeObjectURL(objectUrl)
        objectUrls.current.delete(objectUrl)
        setUploadCount((count) => Math.max(count - 1, 0))
      }
    },
    [messageId, updateImageById],
  )

  const editor = useEditor(
    {
      immediatelyRender: false,
      content: value ?? EMPTY_DOCUMENT,
      editable: !disabled,
      extensions: [
        StarterKit.configure({
          link: false,
          underline: false,
          heading: { levels: [1, 2, 3, 4, 5, 6] },
        }),
        Underline,
        Link.configure({
          openOnClick: false,
          HTMLAttributes: {
            target: "_blank",
            rel: "noopener noreferrer nofollow",
          },
        }),
        TextAlign.configure({ types: ["heading", "paragraph"] }),
        Placeholder.configure({ placeholder: "Mesajınızı burada yazın..." }),
        MessageImageExtension,
      ],
      editorProps: {
        attributes: {
          class:
            "message-editor-content min-h-[360px] px-5 py-4 text-base leading-7 text-foreground outline-none",
          "aria-label": "Mesaj məzmunu",
        },
        handlePaste: (_view, event) => {
          const imageItem = Array.from(event.clipboardData?.items ?? []).find(
            (item) => item.type.startsWith("image/"),
          )
          const file = imageItem?.getAsFile()
          if (!file) return false
          event.preventDefault()
          void startImageUpload(file)
          return true
        },
      },
      onUpdate: ({ editor: currentEditor }) => {
        onChange(currentEditor.getJSON())
      },
    },
    [messageId],
  )

  useEffect(() => {
    editorRef.current = editor
    if (editor) editor.setEditable(!disabled)
    return () => {
      if (editorRef.current === editor) editorRef.current = null
    }
  }, [editor, disabled])

  useEffect(
    () => () => {
      for (const objectUrl of objectUrls.current) URL.revokeObjectURL(objectUrl)
      objectUrls.current.clear()
    },
    [],
  )

  const selectionState = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => ({
      bold: currentEditor?.isActive("bold") ?? false,
      italic: currentEditor?.isActive("italic") ?? false,
      underline: currentEditor?.isActive("underline") ?? false,
      strike: currentEditor?.isActive("strike") ?? false,
      code: currentEditor?.isActive("code") ?? false,
      canUndo: currentEditor?.can().undo() ?? false,
      canRedo: currentEditor?.can().redo() ?? false,
    }),
  })

  function runToolbarAction(action: () => void) {
    if (disabled) return
    action()
  }

  function insertLink() {
    if (!editor) return
    const currentHref = editor.getAttributes("link").href as string | undefined
    const entered = window.prompt("Keçidin ünvanı", currentHref ?? "https://")
    if (entered === null) return
    const href = entered.trim()
    if (!isSafeMessageHref(href)) {
      setUploadError("Keçid yalnız təhlükəsiz http(s), mailto və ya platforma ünvanı ola bilər.")
      return
    }
    setUploadError("")
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run()
  }

  function chooseImage() {
    if (!editor || disabled) return
    selectionBookmark.current = editor.state.selection.getBookmark()
    imageInputRef.current?.click()
  }

  const buttonClass =
    "inline-flex h-9 min-w-9 items-center justify-center rounded-md border border-input px-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:opacity-40"

  return (
    <div className="overflow-hidden rounded-lg border border-input bg-background">
      <div className="flex flex-wrap items-center gap-1 border-b border-input bg-surface p-2">
        <button
          type="button"
          title="Qalın"
          aria-label="Qalın"
          aria-pressed={selectionState?.bold}
          className={`${buttonClass} ${selectionState?.bold ? "bg-accent/15 text-accent" : ""}`}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleBold().run())}
        >
          <strong>B</strong>
        </button>
        <button
          type="button"
          title="Maili"
          aria-label="Maili"
          aria-pressed={selectionState?.italic}
          className={`${buttonClass} ${selectionState?.italic ? "bg-accent/15 text-accent" : ""}`}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleItalic().run())}
        >
          <em>I</em>
        </button>
        <button
          type="button"
          title="Altıxətli"
          aria-label="Altıxətli"
          aria-pressed={selectionState?.underline}
          className={`${buttonClass} ${selectionState?.underline ? "bg-accent/15 text-accent" : ""}`}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleUnderline().run())}
        >
          <u>U</u>
        </button>
        <button
          type="button"
          title="Üstündən xətt"
          aria-label="Üstündən xətt"
          aria-pressed={selectionState?.strike}
          className={`${buttonClass} ${selectionState?.strike ? "bg-accent/15 text-accent" : ""}`}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleStrike().run())}
        >
          <s>S</s>
        </button>
        <button
          type="button"
          title="Sətirdaxili kod"
          aria-label="Sətirdaxili kod"
          aria-pressed={selectionState?.code}
          className={`${buttonClass} ${selectionState?.code ? "bg-accent/15 text-accent" : ""}`}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleCode().run())}
        >
          {"</>"}
        </button>
        <select
          aria-label="Mətn səviyyəsi"
          className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
          disabled={!editor || disabled}
          defaultValue="paragraph"
          onChange={(event) => {
            if (!editor) return
            const level = Number(event.target.value)
            if (level === 0) editor.chain().focus().setParagraph().run()
            else editor.chain().focus().toggleHeading({ level: level as 1 | 2 | 3 | 4 | 5 | 6 }).run()
            event.currentTarget.value = "paragraph"
          }}
        >
          <option value="paragraph">Paraqraf</option>
          <option value="1">Başlıq 1</option>
          <option value="2">Başlıq 2</option>
          <option value="3">Başlıq 3</option>
          <option value="4">Başlıq 4</option>
          <option value="5">Başlıq 5</option>
          <option value="6">Başlıq 6</option>
        </select>
        <button
          type="button"
          title="Siyahı"
          aria-label="Markerli siyahı"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleBulletList().run())}
        >
          • Siyahı
        </button>
        <button
          type="button"
          title="Nömrəli siyahı"
          aria-label="Nömrəli siyahı"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleOrderedList().run())}
        >
          1. Siyahı
        </button>
        <button
          type="button"
          title="Sitat"
          aria-label="Sitat"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().toggleBlockquote().run())}
        >
          Sitat
        </button>
        <button
          type="button"
          title="Keçid əlavə et"
          aria-label="Keçid əlavə et"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={insertLink}
        >
          Keçid
        </button>
        <button
          type="button"
          title="Şəkil əlavə et"
          aria-label="Şəkil əlavə et"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={chooseImage}
        >
          Şəkil
        </button>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          className="sr-only"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ""
            if (file) void startImageUpload(file, selectionBookmark.current)
            selectionBookmark.current = null
          }}
        />
        <span className="mx-1 h-6 border-l border-input" />
        <button
          type="button"
          aria-label="Sola düzlə"
          title="Sola düzlə"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().setTextAlign("left").run())}
        >
          Sol
        </button>
        <button
          type="button"
          aria-label="Mərkəzə düzlə"
          title="Mərkəzə düzlə"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().setTextAlign("center").run())}
        >
          Mərkəz
        </button>
        <button
          type="button"
          aria-label="Sağa düzlə"
          title="Sağa düzlə"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().setTextAlign("right").run())}
        >
          Sağ
        </button>
        <button
          type="button"
          aria-label="Üfüqi xətt"
          title="Üfüqi xətt"
          className={buttonClass}
          disabled={!editor || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => runToolbarAction(() => editor?.chain().focus().setHorizontalRule().run())}
        >
          Xətt
        </button>
        <span className="mx-1 h-6 border-l border-input" />
        <button
          type="button"
          aria-label="Geri al"
          title="Geri al"
          className={buttonClass}
          disabled={!selectionState?.canUndo || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().undo().run()}
        >
          Geri
        </button>
        <button
          type="button"
          aria-label="Təkrar et"
          title="Təkrar et"
          className={buttonClass}
          disabled={!selectionState?.canRedo || disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => editor?.chain().focus().redo().run()}
        >
          Təkrar
        </button>
      </div>

      <EditorContent editor={editor} />
      {uploadCount > 0 && (
        <p role="status" className="border-t border-input px-4 py-2 text-xs text-muted-foreground">
          {uploadCount} şəkil yüklənir. Göndərmə yükləmə bitdikdən sonra aktiv olacaq.
        </p>
      )}
      {uploadError && (
        <p role="alert" className="border-t border-destructive/20 bg-destructive/5 px-4 py-2 text-sm text-destructive">
          {uploadError}
        </p>
      )}
    </div>
  )
}
