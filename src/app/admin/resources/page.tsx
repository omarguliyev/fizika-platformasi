"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Loading } from "@/components/ui/loading"

type ResourceRow = {
  id: string
  title: string
  description: string | null
  fileUrl: string | null
  thumbnailUrl: string | null
  category: string
  topic: string | null
  level: string
  resourceType: string
  year: number | null
  stage: string | null
  tags: string[] | string | null
  fileSize: number | null
  mimeType: string | null
  originalFilename: string | null
  isPublished: boolean
  createdAt: string
  updatedAt: string | null
}

type Category = { id: string; name: string }

const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: "Junior",
  SENIOR: "Senior",
  BOTH: "Hər iki səviyyə",
}
const LEVEL_BADGE: Record<string, string> = {
  JUNIOR: "bg-surface-success border-success/20 text-success",
  SENIOR: "bg-surface-info border-info/20 text-info",
  BOTH: "bg-surface-muted border-border text-muted-foreground",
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
const CATEGORY_LABEL: Record<string, string> = {
  mexanika: "Mexanika",
  elektrik: "Elektrik",
  termodinamika: "Termodinamika",
  optika: "Optika",
  maqnetizm: "Maqnetizm",
}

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

export default function AdminResources() {
  const [resources, setResources] = useState<ResourceRow[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    category: "",
    level: "",
    resourceType: "",
    search: "",
  })
  const [hasMore, setHasMore] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"add" | "edit">("add")
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "",
    topic: "",
    level: "JUNIOR",
    resourceType: "PDF",
    year: "",
    tags: "",
    isPublished: true,
    file: null as File | null,
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [filePreview, setFilePreview] = useState<{ name: string; size: number } | null>(null)

  const fetchResources = useCallback(async (append = false) => {
    if (!append) setLoading(true)
    setError(null)
    try {
      const queryParams = new URLSearchParams()
      if (filters.category) queryParams.append("category", filters.category)
      if (filters.level) queryParams.append("level", filters.level)
      if (filters.resourceType) queryParams.append("resourceType", filters.resourceType)
      if (filters.search) queryParams.append("search", filters.search)
      queryParams.append("limit", "50")
      queryParams.append("offset", String(append ? resources.length : 0))

      const response = await fetch(`/api/resources?${queryParams.toString()}`)
      if (!response.ok) throw new Error("Failed to fetch resources")
      const data = await response.json()
      if (append) {
        setResources((prev) => [...prev, ...(Array.isArray(data.data) ? data.data : [])])
      } else {
        setResources(Array.isArray(data.data) ? data.data : [])
      }
      setHasMore(data.hasMore ?? false)
    } catch (err) {
      setError("Failed to load resources")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [filters.category, filters.level, filters.resourceType, filters.search, resources.length])

  const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    const { name, value } = e.target
    setError(null)
    setFilters((prev) => ({ ...prev, [name]: value }))
  }

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null)
    setFilters((prev) => ({ ...prev, search: e.target.value }))
  }

  const handleAddResource = () => {
    setModalType("add")
    setFormData({
      title: "",
      description: "",
      category: "",
      topic: "",
      level: "JUNIOR",
      resourceType: "PDF",
      year: "",
      tags: "",
      isPublished: true,
      file: null,
    })
    setEditingId(null)
    setUploadProgress(0)
    setFilePreview(null)
    setModalOpen(true)
  }

  const handleEditResource = (resource: ResourceRow) => {
    setModalType("edit")
    setFormData({
      title: resource.title || "",
      description: resource.description || "",
      category: resource.category || "",
      topic: resource.topic || "",
      level: resource.level || "JUNIOR",
      resourceType: resource.resourceType || "PDF",
      year: resource.year ? String(resource.year) : "",
      tags: Array.isArray(resource.tags) ? resource.tags.join(",") : (resource.tags || ""),
      isPublished: resource.isPublished,
      file: null,
    })
    setEditingId(resource.id)
    setUploadProgress(0)
    setFilePreview(null)
    setModalOpen(true)
  }

  const handleFormChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleIsPublishedChange = (checked: boolean) => {
    setFormData((prev) => ({ ...prev, isPublished: checked }))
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
      }
    } else {
      setFilePreview(null)
    }
  }

  const removeFile = () => {
    setFormData((prev) => ({ ...prev, file: null }))
    setFilePreview(null)
    // Reset the file input by finding it and clearing its value
    const input = document.getElementById("modal-file") as HTMLInputElement | null
    if (input) input.value = ""
  }

  const buildFormData = (): FormData => {
    const fd = new FormData()
    fd.append("title", formData.title)
    fd.append("description", formData.description)
    fd.append("category", formData.category)
    fd.append("topic", formData.topic || "")
    fd.append("level", formData.level)
    fd.append("resourceType", formData.resourceType)
    fd.append("year", formData.year || "")
    fd.append("stage", "")
    fd.append("tags", formData.tags)
    fd.append("isPublished", String(formData.isPublished))
    if (formData.file) {
      fd.append("file", formData.file)
    }
    return fd
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    setUploadProgress(0)

    if (!formData.title || !formData.level || !formData.resourceType) {
      setError("Başlıq, səviyyə və resurs növü tələb olunur.")
      setSaving(false)
      return
    }

    try {
      const fd = buildFormData()

      let response: Response
      if (modalType === "add") {
        response = await fetch("/api/resources", { method: "POST", body: fd })
      } else if (modalType === "edit" && editingId) {
        response = await fetch(`/api/resources/${editingId}`, { method: "PUT", body: fd })
      } else {
        throw new Error("Resursu saxlamaq olmadı.")
      }

      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Resursu saxlamaq olmadı.")

      setModalOpen(false)
      setFormData((prev) => ({ ...prev, file: null }))
      setFilePreview(null)
      setUploadProgress(0)
      fetchResources()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Resursu saxlamaq olmadı.")
      console.error(err)
    } finally {
      setSaving(false)
      setUploadProgress(0)
    }
  }

  const handleTogglePublish = async (resource: ResourceRow) => {
    const newValue = !resource.isPublished
    try {
      const fd = new FormData()
      fd.append("title", resource.title)
      fd.append("description", resource.description || "")
      fd.append("category", resource.category)
      fd.append("topic", resource.topic || "")
      fd.append("level", resource.level)
      fd.append("resourceType", resource.resourceType)
      fd.append("year", resource.year ? String(resource.year) : "")
      fd.append("tags", Array.isArray(resource.tags) ? resource.tags.join(",") : "")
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
    let active = true
    fetch("/api/categories?type=TOPIC")
      .then(async (response) => {
        if (!response.ok) throw new Error("Kateqoriyaları yükləmək olmadı.")
        return response.json()
      })
      .then((data) => {
        if (active) setCategories(Array.isArray(data) ? data : [])
      })
      .catch((reason: unknown) => {
        if (active) console.error("Error fetching resource categories:", reason)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    fetchResources()
  }, [fetchResources])

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Resurslar İdarəetməsi</h2>
          <p className="text-sm text-muted-foreground">
            PDF fayllarını Supabase Storage-da saxlayın və resurs metadata-larını idarə edin.
          </p>
        </div>
        <Button onClick={handleAddResource} className="w-auto">
          Yeni Resurs Əlavə Et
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

      {/* Search and filters */}
      <Card>
        <CardContent className="p-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="relative w-full md:w-80">
              <Input
                type="text"
                placeholder="Axtarış..."
                value={filters.search}
                onChange={handleSearchChange}
                className="w-full pl-10"
              />
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <svg className="w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z" />
                </svg>
              </div>
            </div>
            <div className="flex-1 md:w-auto space-x-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <Select
                name="category"
                value={filters.category}
                onChange={handleFilterChange}
                className="w-full"
              >
                <option value="">Kateqorija seçin</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.name}>
                    {category.name}
                  </option>
                ))}
              </Select>
              <Select
                name="level"
                value={filters.level}
                onChange={handleFilterChange}
                className="w-full"
              >
                <option value="">Səviyyə seçin</option>
                <option value="JUNIOR">Junior</option>
                <option value="SENIOR">Senior</option>
                <option value="BOTH">Hər iki səviyyə</option>
              </Select>
              <Select
                name="resourceType"
                value={filters.resourceType}
                onChange={handleFilterChange}
                className="w-full"
              >
                <option value="">Resurs növü seçin</option>
                <option value="BOOK">Kitab</option>
                <option value="PDF">PDF</option>
                <option value="VIDEO">Video dərs</option>
                <option value="TEST">Test/imtahan</option>
                <option value="ARTICLE">Məqalə</option>
                <option value="OTHER">Digər</option>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Resources table */}
      <Card>
        <CardHeader>
          <CardTitle>Resurs Cədvəli</CardTitle>
          <CardDescription>
            Supabase Storage-da saxlanılan PDF faylları və metadata-ları.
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
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">İl</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Nəşr</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-input">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center">
                      <Loading label="Yüklənir..." />
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-destructive">{error}</td>
                  </tr>
                ) : resources.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir resurs tapılmadı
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
                        <Badge variant="outline" className="text-xs">
                          {CATEGORY_LABEL[resource.category] || resource.category || "-"}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className={LEVEL_BADGE[resource.level]}>
                          {LEVEL_LABEL[resource.level]}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className="text-xs">
                          {TYPE_LABEL[resource.resourceType] || resource.resourceType}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-muted-foreground">{resource.year || "-"}</span>
                      </td>
                      <td className="text-center px-6 py-4">
                        <input
                          type="checkbox"
                          checked={resource.isPublished}
                          onChange={() => handleTogglePublish(resource)}
                          disabled={saving}
                          className={`ml-2 rounded border-input ${resource.isPublished ? "text-success" : ""}`}
                        />
                        <span className={`text-xs font-medium ml-2 ${resource.isPublished ? "text-success" : "text-muted-foreground"}`}>
                          {resource.isPublished ? "Nəşr olunub" : "Gizlənib"}
                        </span>
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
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

      {hasMore && resources.length > 0 && (
        <div className="flex justify-center">
          <button
            onClick={() => fetchResources(true)}
            disabled={loading}
            className="px-6 py-2 rounded-md border border-input text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
          >
            {loading ? "Yüklənir..." : "Daha çox yüklə"}
          </button>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-foreground">
                {modalType === "add" ? "Yeni Resurs Əlavə Et" : "Resursu Redaktə Et"}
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
                <Label htmlFor="modal-title" className="text-sm font-medium text-muted-foreground">
                  Başlıq
                </Label>
                <Input
                  id="modal-title"
                  name="title"
                  type="text"
                  required
                  value={formData.title}
                  onChange={handleFormChange}
                  className="w-full"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-description" className="text-sm font-medium text-muted-foreground">
                  Təsvif
                </Label>
                <textarea
                  id="modal-description"
                  name="description"
                  rows={3}
                  value={formData.description}
                  onChange={handleFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-category" className="text-sm font-medium text-muted-foreground">
                  Kateqorija
                </Label>
                <Select
                  id="modal-category"
                  name="category"
                  required
                  value={formData.category}
                  onChange={handleFormChange}
                  className="w-full"
                >
                  <option value="">Kateqorija seçin</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.name}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-topic" className="text-sm font-medium text-muted-foreground">
                  Mövzu (isteyə bağlı)
                </Label>
                <Input
                  id="modal-topic"
                  name="topic"
                  type="text"
                  value={formData.topic}
                  onChange={handleFormChange}
                  className="w-full"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="modal-level" className="text-sm font-medium text-muted-foreground">
                    Səviyyə
                  </Label>
                  <Select
                    id="modal-level"
                    name="level"
                    required
                    value={formData.level}
                    onChange={handleFormChange}
                    className="w-full"
                  >
                    <option value="JUNIOR">Junior</option>
                    <option value="SENIOR">Senior</option>
                    <option value="BOTH">Hər iki səviyyə</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modal-resourceType" className="text-sm font-medium text-muted-foreground">
                    Resurs növü
                  </Label>
                  <Select
                    id="modal-resourceType"
                    name="resourceType"
                    required
                    value={formData.resourceType}
                    onChange={handleFormChange}
                    className="w-full"
                  >
                    <option value="BOOK">Kitab</option>
                    <option value="PDF">PDF</option>
                    <option value="VIDEO">Video dərs</option>
                    <option value="TEST">Test/imtahan</option>
                    <option value="ARTICLE">Məqalə</option>
                    <option value="OTHER">Digər</option>
                  </Select>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="modal-year" className="text-sm font-medium text-muted-foreground">
                    İl (isteyə bağlı)
                  </Label>
                  <Input
                    id="modal-year"
                    name="year"
                    type="number"
                    value={formData.year}
                    onChange={handleFormChange}
                    className="w-full"
                    placeholder="2024"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modal-tags" className="text-sm font-medium text-muted-foreground">
                    Etiketlər (vergüllə ayrılmış, isteyə bağlı)
                  </Label>
                  <Input
                    id="modal-tags"
                    name="tags"
                    type="text"
                    value={formData.tags}
                    onChange={handleFormChange}
                    className="w-full"
                    placeholder="mexanika, junior, 2024"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-file" className="text-sm font-medium text-muted-foreground">
                  PDF fayl yüklə (isteyə bağlı)
                </Label>
                <input
                  id="modal-file"
                  type="file"
                  accept=".pdf"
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
                {!filePreview && !formData.file && modalType === "add" && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Maksimum 50 MB. Yalnız PDF fayllar qəbul edilir.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    id="modal-isPublished"
                    name="isPublished"
                    type="checkbox"
                    checked={formData.isPublished}
                    onChange={(e) => handleIsPublishedChange(e.target.checked)}
                    className="rounded border-input"
                  />
                  <Label htmlFor="modal-isPublished" className="text-sm font-medium text-muted-foreground">
                    Nəşr et
                  </Label>
                </div>
              </div>
              {uploadProgress > 0 && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Yüklənir...</span>
                    <span>{Math.round(uploadProgress)}%</span>
                  </div>
                  <div className="w-full bg-muted rounded-full h-2">
                    <div
                      className="bg-accent h-2 rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(uploadProgress, 100)}%` }}
                    />
                  </div>
                </div>
              )}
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
    case "TEST": return "📝"
    case "ARTICLE": return "📰"
    default: return "📎"
  }
}
