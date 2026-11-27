"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Loading } from "@/components/ui/loading"
import { MAX_RESOURCE_FILE_SIZE, RESOURCE_BUCKET } from "@/lib/resource-upload"
import { createClient as createSupabaseBrowserClient } from "@/utils/supabase/client"

type ResourceRow = {
  id: string
  title: string
  description: string | null
  fileUrl: string | null
  category: string
  categories?: string[]
  level: string
  resourceType: string
  year: number | null
  fileSize: number | null
  originalFilename: string | null
  isPublished: boolean
  createdAt: string
}

type Category = { id: string; name: string }
type UploadTicket = { resourceId: string; storagePath: string; token: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

async function readApiResponse(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text()
  let payload: unknown
  try {
    payload = JSON.parse(text)
  } catch {
    const detail = text.trim().replace(/\s+/g, " ").slice(0, 180)
    if (!response.ok) {
      throw new Error(
        detail
          ? `${detail} (HTTP ${response.status})`
          : `Server returned HTTP ${response.status}.`,
      )
    }
    throw new Error(`Server returned a non-JSON response (HTTP ${response.status}).`)
  }

  if (!response.ok) {
    throw new Error(
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `Request failed with HTTP ${response.status}.`,
    )
  }
  if (!isRecord(payload)) {
    throw new Error("Server returned an invalid response.")
  }
  return payload
}

const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: "Junior",
  SENIOR: "Senior",
  BOTH: "Hər iki səviyyə",
}

const TYPE_LABEL: Record<string, string> = {
  BOOK: "Kitab",
  PDF: "PDF",
  VIDEO: "Video dərs",
  TEST: "Test/imtahan",
  ARTICLE: "Məqalə",
  PAST_PAPER: "Keçmiş Məsələ",
  OTHER: "Digər",
}

const RESOURCE_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "BOOK", label: "Kitab" },
  { value: "PDF", label: "PDF" },
  { value: "VIDEO", label: "Video dərs" },
  { value: "ARTICLE", label: "Məqalə" },
  { value: "OTHER", label: "Digər" },
]

const LEVEL_OPTIONS: { value: string; label: string }[] = [
  { value: "JUNIOR", label: "Junior" },
  { value: "SENIOR", label: "Senior" },
  { value: "BOTH", label: "Hər iki səviyyə" },
]

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "-"
  const units = ["B", "KB", "MB", "GB"]
  let size = bytes
  let unitIdx = 0
  while (size >= 1024 && unitIdx < units.length - 1) {
    size /= 1024
    unitIdx++
  }
  return `${size.toFixed(unitIdx === 0 ? 0 : 2)} ${units[unitIdx]}`
}

export default function Kitabxana() {
  const [resources, setResources] = useState<ResourceRow[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"add" | "edit">("add")
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    categories: [] as string[],
    level: "JUNIOR",
    resourceType: "PDF",
    year: "",
    isPublished: true,
    file: null as File | null,
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [filePreview, setFilePreview] = useState<{ name: string; size: number } | null>(null)

  const fetchResources = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch("/api/resources?limit=100")
      if (!response.ok) throw new Error("Failed to load resources")
      const data = await response.json()
      setResources(Array.isArray(data.data) ? data.data : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load resources")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchCategories = useCallback(async () => {
    try {
      const response = await fetch("/api/categories?type=TOPIC")
      if (!response.ok) return
      const data = await response.json()
      setCategories(Array.isArray(data) ? data : [])
    } catch {
      // continue without categories
    }
  }, [])

  const handleAddResource = () => {
    setModalType("add")
    setFormData({
      title: "",
      description: "",
      categories: [],
      level: "JUNIOR",
      resourceType: "PDF",
      year: "",
      isPublished: true,
      file: null,
    })
    setEditingId(null)
    setFilePreview(null)
    setModalOpen(true)
  }

  const handleEditResource = (resource: ResourceRow) => {
    setModalType("edit")
    setFormData({
      title: resource.title || "",
      description: resource.description || "",
      categories: resource.categories?.length
        ? resource.categories
        : resource.category
          ? [resource.category]
          : [],
      level: resource.level || "JUNIOR",
      resourceType: resource.resourceType || "PDF",
      year: resource.year ? String(resource.year) : "",
      isPublished: resource.isPublished,
      file: null,
    })
    setEditingId(resource.id)
    setFilePreview(null)
    setModalOpen(true)
  }

  const handleFormChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0] || null
    setFormData((prev) => ({ ...prev, file: selectedFile }))
    if (selectedFile) {
      setFilePreview({ name: selectedFile.name, size: selectedFile.size })
      if (!selectedFile.type || selectedFile.type !== "application/pdf") {
        alert("Yalnız PDF faylları seçə bilərsiniz.")
        setFormData((prev) => ({ ...prev, file: null }))
        setFilePreview(null)
      } else if (selectedFile.size === 0 || selectedFile.size > MAX_RESOURCE_FILE_SIZE) {
        alert("PDF faylının ölçüsü 50 MB-dan çox olmamalıdır.")
        setFormData((prev) => ({ ...prev, file: null }))
        setFilePreview(null)
      }
    } else {
      setFilePreview(null)
    }
  }

  const removeFile = () => {
    setFormData((prev) => ({ ...prev, file: null }))
    setFilePreview(null)
    const input = document.getElementById("kitabxana-file") as HTMLInputElement | null
    if (input) input.value = ""
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)

    if (
      !formData.title ||
      !formData.level ||
      !formData.resourceType ||
      (modalType === "add" && !formData.file)
    ) {
      setError("Başlıq, səviyyə, resurs növü və yeni resurs üçün PDF faylı tələb olunur.")
      setSaving(false)
      return
    }

    let uploadTicket: UploadTicket | null = null
    let uploadCompleted = false
    let finalizeResponseFailed = false
    let uploadCleanupAttempted = false

    const cleanupUpload = async () => {
      if (!uploadTicket || uploadCleanupAttempted) return
      uploadCleanupAttempted = true
      try {
        const cleanupResponse =
          modalType === "add"
            ? await fetch(`/api/resources/${uploadTicket.resourceId}`, { method: "DELETE" })
            : await fetch("/api/resources/upload-url", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  resourceId: uploadTicket.resourceId,
                  storagePath: uploadTicket.storagePath,
                }),
              })
        await readApiResponse(cleanupResponse)
      } catch (cleanupError) {
        console.error("Could not clean up the failed resource upload:", cleanupError)
      }
    }

    try {
      if (modalType === "edit" && !editingId) {
        throw new Error("Resursu saxlamaq olmadı.")
      }

      if (formData.file) {
        const uploadUrlResponse = await fetch("/api/resources/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            resourceId: modalType === "edit" ? editingId : undefined,
            fileName: formData.file.name,
            fileSize: formData.file.size,
            contentType: formData.file.type,
            title: formData.title,
            description: formData.description,
            category: formData.categories[0] || "",
            categories: formData.categories,
            level: formData.level,
            resourceType: formData.resourceType,
            year: formData.year,
            isPublished: formData.isPublished,
          }),
        })
        const uploadUrlData = await readApiResponse(uploadUrlResponse)
        if (
          typeof uploadUrlData.resourceId !== "string" ||
          typeof uploadUrlData.storagePath !== "string" ||
          typeof uploadUrlData.token !== "string"
        ) {
          throw new Error("Fayl yükləmə bağlantısı düzgün deyil.")
        }
        uploadTicket = {
          resourceId: uploadUrlData.resourceId,
          storagePath: uploadUrlData.storagePath,
          token: uploadUrlData.token,
        }

        const { error: uploadError } = await createSupabaseBrowserClient()
          .storage.from(RESOURCE_BUCKET)
          .uploadToSignedUrl(
            uploadTicket.storagePath,
            uploadTicket.token,
            formData.file,
            { contentType: formData.file.type, upsert: false },
          )
        if (uploadError) {
          await cleanupUpload()
          throw new Error(`Faylı Supabase Storage-a yükləmək olmadı: ${uploadError.message}`)
        }
        uploadCompleted = true
      }

      const resourceId = uploadTicket?.resourceId ?? editingId
      if (!resourceId) {
        throw new Error("Resurs ID-si tapılmadı.")
      }
      const resourceData: Record<string, unknown> = {
        title: formData.title,
        description: formData.description,
        category: formData.categories[0] || "",
        categories: formData.categories,
        level: formData.level,
        resourceType: formData.resourceType,
        year: formData.year,
        stage: "",
        tags: [],
        isPublished: formData.isPublished,
      }
      if (formData.file && uploadTicket) {
        resourceData.fileUrl = uploadTicket.storagePath
        resourceData.fileSize = formData.file.size
        resourceData.mimeType = formData.file.type
        resourceData.originalFilename = formData.file.name
      }

      const response = await fetch(`/api/resources/${resourceId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(resourceData),
      })
      finalizeResponseFailed = !response.ok
      await readApiResponse(response)

      setModalOpen(false)
      setFormData((prev) => ({ ...prev, file: null }))
      setFilePreview(null)
      fetchResources()
    } catch (err) {
      if (uploadTicket && (!uploadCompleted || finalizeResponseFailed)) {
        await cleanupUpload()
      }
      setError(err instanceof Error ? err.message : "Resursu saxlamaq olmadı.")
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  const handleTogglePublish = async (resource: ResourceRow) => {
    const newValue = !resource.isPublished
    try {
      const fd = new FormData()
      const selectedCategories = resource.categories?.length
        ? resource.categories
        : [resource.category]
      fd.append("title", resource.title)
      fd.append("description", resource.description || "")
      fd.append("category", resource.category)
      const categories = selectedCategories.filter(Boolean)
      if (categories.length) {
        categories.forEach((category) => fd.append("categories", category))
      } else {
        fd.append("categories", "")
      }
      fd.append("level", resource.level)
      fd.append("resourceType", resource.resourceType)
      fd.append("year", resource.year ? String(resource.year) : "")
      fd.append("tags", "")
      fd.append("isPublished", String(newValue))

      const response = await fetch(`/api/resources/${resource.id}`, {
        method: "PUT",
        body: fd,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Nəşriyyət statusunu dəyişmək olmadı.")
      fetchResources()
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Nəşriyyət statusunu dəyişmək olmadı.")
    }
  }

  const handleDeleteResource = async (id: string) => {
    if (!window.confirm("Bu resursu silmək istədiyinizdən əminsiniz?")) return
    try {
      const response = await fetch(`/api/resources/${id}`, { method: "DELETE" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Resursu silmək olmadı.")
      fetchResources()
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Resursu silmək olmadı.")
    }
  }

  useEffect(() => {
    void fetchResources()
    void fetchCategories()
  }, [fetchResources, fetchCategories])

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Kitabxana</h2>
          <p className="text-sm text-muted-foreground">
            Kitab və problem PDF fayllarını Supabase Storage-da saxlayın və idarə edin.
          </p>
        </div>
        <Button onClick={handleAddResource} className="w-auto">
          Yeni PDF Əlavə Et
        </Button>
      </div>

      {error && (
        <Card variant="destructive">
          <CardContent className="p-4">
            {error}
            <button
              onClick={() => setError(null)}
              className="ml-2 text-xs underline text-muted-foreground"
            >
              Bağla
            </button>
          </CardContent>
        </Card>
      )}

      {/* Resources table */}
      <Card>
        <CardHeader>
          <CardTitle>Kitabxana Cədvəli</CardTitle>
          <CardDescription>
            Supabase Storage-da saxlanılan PDF faylları.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-input">
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Başlıq</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Fayl</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Kateqorija</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Səviyyə</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Növ</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Nəşr</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-input">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center">
                      <Loading label="Yüklənir..." />
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-destructive">{error}</td>
                  </tr>
                ) : resources.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir fayl tapılmadı
                    </td>
                  </tr>
                ) : (
                  resources.map((resource) => (
                    <tr key={resource.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          <div className="h-10 w-10 rounded-lg flex items-center justify-center bg-surface-muted text-muted-foreground">
                            {getResourceIcon(resource.resourceType)}
                          </div>
                          <div>
                            <h3 className="font-medium text-foreground">{resource.title}</h3>
                            <p className="text-xs text-muted-foreground">{resource.description || ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm">
                          <span className="font-medium text-foreground">
                            {resource.originalFilename || resource.fileUrl || "-"}
                          </span>
                          <br />
                          <span className="text-xs text-muted-foreground">
                            {formatBytes(resource.fileSize)}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1">
                          {(resource.categories?.length
                            ? resource.categories
                            : resource.category
                              ? [resource.category]
                              : []
                          ).map((category) => (
                            <Badge key={category} variant="outline" className="text-xs">
                              {category}
                            </Badge>
                          ))}
                          {!resource.categories?.length && !resource.category && "-"}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className={resource.level ? "bg-surface-success border-success/20 text-success" : "border-input text-muted-foreground"}>
                          {LEVEL_LABEL[resource.level] || resource.level}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className="text-xs">
                          {TYPE_LABEL[resource.resourceType] || resource.resourceType}
                        </Badge>
                      </td>
                      <td className="text-center px-6 py-4">
                        <input
                          type="checkbox"
                          checked={resource.isPublished}
                          onChange={() => handleTogglePublish(resource)}
                          disabled={saving}
                          className="rounded border-input"
                        />
                        <span className={`text-xs font-medium ml-2 ${resource.isPublished ? "text-success" : "text-muted-foreground"}`}>
                          {resource.isPublished ? "Nəşr olunub" : "Gizlənib"}
                        </span>
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
                        {resource.fileUrl && (
                          <>
                            <a
                              href={`/api/resources/${resource.id}/download`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                            >
                              Görüntülə
                            </a>
                            <a
                              href={`/api/resources/${resource.id}/download?download=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                            >
                              Yüklə
                            </a>
                          </>
                        )}
                        <button
                          onClick={() => handleEditResource(resource)}
                          className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                          disabled={saving}
                        >
                          Redaktə
                        </button>
                        <button
                          onClick={() => handleDeleteResource(resource.id)}
                          className="px-3 py-1.5 rounded-md border border-destructive/50 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
                          disabled={saving}
                        >
                          Sil
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-foreground">
                {modalType === "add" ? "Yeni PDF Əlavə Et" : "PDF-ni Redaktə Et"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="kb-title" className="text-sm font-medium text-muted-foreground">
                  Başlıq
                </Label>
                <Input
                  id="kb-title"
                  name="title"
                  type="text"
                  required
                  value={formData.title}
                  onChange={handleFormChange}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="kb-description" className="text-sm font-medium text-muted-foreground">
                  Təsvif
                </Label>
                <textarea
                  id="kb-description"
                  name="description"
                  rows={3}
                  value={formData.description}
                  onChange={handleFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div className="space-y-2">
                <p id="kb-category-label" className="text-sm font-medium text-muted-foreground">
                  Mövzular
                </p>
                <fieldset
                  aria-labelledby="kb-category-label"
                  className="rounded-md border border-input bg-background p-3"
                >
                  <legend className="sr-only">Mövzuları seçin</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {categories.map((category) => (
                      <label
                        key={category.id}
                        className="flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-foreground hover:bg-accent/50 focus-within:ring-2 focus-within:ring-ring"
                      >
                        <input
                          type="checkbox"
                          name="categories"
                          value={category.name}
                          checked={formData.categories.includes(category.name)}
                          onChange={(e) =>
                            setFormData((prev) => ({
                              ...prev,
                              categories: e.target.checked
                                ? [...prev.categories, category.name]
                                : prev.categories.filter((name) => name !== category.name),
                            }))
                          }
                          className="rounded border-input accent-primary"
                        />
                        <span>{category.name}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {formData.categories.length
                    ? `${formData.categories.length} mövzu seçilib`
                    : "Bir və ya daha çox mövzu seçin"}
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="kb-level" className="text-sm font-medium text-muted-foreground">
                    Səviyyə
                  </Label>
                  <Select
                    id="kb-level"
                    name="level"
                    required
                    value={formData.level}
                    onChange={handleFormChange}
                    className="w-full"
                  >
                    {LEVEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="kb-resourceType" className="text-sm font-medium text-muted-foreground">
                    Resurs növü
                  </Label>
                  <Select
                    id="kb-resourceType"
                    name="resourceType"
                    required
                    value={formData.resourceType}
                    onChange={handleFormChange}
                    className="w-full"
                  >
                    {RESOURCE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="kb-year" className="text-sm font-medium text-muted-foreground">
                    İl (isteyə bağlı)
                  </Label>
                  <Input
                    id="kb-year"
                    name="year"
                    type="number"
                    value={formData.year}
                    onChange={handleFormChange}
                    className="w-full"
                    placeholder="2024"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="kb-isPublished" className="text-sm font-medium text-muted-foreground">
                    Nəşr et
                  </Label>
                  <input
                    id="kb-isPublished"
                    name="isPublished"
                    type="checkbox"
                    checked={formData.isPublished}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, isPublished: e.target.checked }))
                    }
                    className="rounded border-input"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="kitabxana-file" className="text-sm font-medium text-muted-foreground">
                  PDF fayl yüklə {modalType === "add" ? "(məcburi)" : "(dəyişmək istəsəniz)"}
                </Label>
                <input
                  id="kitabxana-file"
                  type="file"
                  accept=".pdf"
                  required={modalType === "add"}
                  onChange={handleFileChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
                {filePreview && (
                  <div className="flex items-center gap-2 p-2 surface-info rounded-md border border-info/20 text-info text-xs">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3" />
                    </svg>
                    <span>{filePreview.name}</span>
                    <span>({formatBytes(filePreview.size)})</span>
                    <button
                      type="button"
                      onClick={removeFile}
                      className="ml-auto underline hover:text-info transition-colors"
                    >
                      Kaldır
                    </button>
                  </div>
                )}
              </div>
              <div className="flex justify-end space-x-3 mt-6">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors disabled:opacity-50"
                  disabled={saving}
                >
                  Ləğv Et
                </button>
                <Button type="submit" disabled={saving} className="w-auto">
                  {saving ? "Saxlanır..." : modalType === "add" ? "Əlavə Et" : "Yadda Saxla"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function getResourceIcon(type: string): React.ReactNode {
  switch (type) {
    case "BOOK": return "📚"
    case "PDF": return "📄"
    case "VIDEO": return "🎥"
    case "ARTICLE": return "📰"
    default: return "📎"
  }
}
