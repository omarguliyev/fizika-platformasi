"use client"

import { useState, useEffect, useCallback } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Loading } from "@/components/ui/loading"

type PastPaperRow = {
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

type RFOYear = {
  id: string
  year: number
  label: string
  stages: { id: string; yearId: string; stage: string }[]
}

const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: "Junior",
  SENIOR: "Senior",
  BOTH: "Hər iki səviyyə",
}

const LEVEL_BADGE: Record<string, string> = {
  JUNIOR: "bg-surface-success border-success/20 text-success",
  SENIOR: "bg-surface-info border-info/20 text-info",
  BOTH: "bg-surface-warning border-warning/20 text-warning",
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

export default function AdminPastPapers() {
  const [pastPapers, setPastPapers] = useState<PastPaperRow[]>([])
  const [years, setYears] = useState<RFOYear[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"add" | "edit">("add")
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    division: "JUNIOR",
    year: "",
    stage: "",
    file: null as File | null,
    isPublished: true,
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [filePreview, setFilePreview] = useState<{ name: string; size: number } | null>(null)

  // 3-way division selector: Junior / Senior / BOTH
  const DIVISION_OPTIONS = [
    { value: "JUNIOR", label: "Junior (8–9)" },
    { value: "SENIOR", label: "Senior (10–11)" },
    { value: "BOTH", label: "Hər iki səviyyə" },
  ]

  const fetchPastPapers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const queryParams = new URLSearchParams()
      queryParams.append("resourceType", "PAST_PAPER")
      queryParams.append("limit", "100")

      const response = await fetch(`/api/resources?${queryParams.toString()}`)
      if (!response.ok) throw new Error("Keçmiş məsələləri yükləmək olmadı.")
      const data = await response.json()
      setPastPapers(Array.isArray(data.data) ? data.data : [])
    } catch (err) {
      setError("Keçmiş məsələləri yükləmək olmadı.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchYears = useCallback(async () => {
    try {
      const response = await fetch("/api/rfo-years")
      if (!response.ok) throw new Error("İlləri yükləmək olmadı.")
      const data = await response.json()
      setYears(Array.isArray(data) ? data : [])
    } catch (err) {
      console.error("Error fetching years:", err)
    }
  }, [])

  const handleAddPastPaper = () => {
    setModalType("add")
    setFormData({
      title: "",
      description: "",
      division: "JUNIOR",
      year: "",
      stage: "",
      file: null,
      isPublished: true,
    })
    setEditingId(null)
    setUploadProgress(0)
    setFilePreview(null)
    setModalOpen(true)
  }

  const handleEditPastPaper = (paper: PastPaperRow) => {
    setModalType("edit")
    setFormData({
      title: paper.title || "",
      description: paper.description || "",
      division: paper.level || "JUNIOR",
      year: paper.year ? String(paper.year) : "",
      stage: paper.stage || "",
      file: null,
      isPublished: paper.isPublished,
    })
    setEditingId(paper.id)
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

  const handleDivisionChange = (value: string) => {
    setFormData((prev) => ({ ...prev, division: value }))
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0] || null
    setFormData((prev) => ({ ...prev, file: selectedFile }))
    if (selectedFile) {
      setFilePreview({ name: selectedFile.name, size: selectedFile.size })
    } else {
      setFilePreview(null)
    }
  }

  const removeFile = () => {
    setFormData((prev) => ({ ...prev, file: null }))
    setFilePreview(null)
    const input = document.getElementById("modal-file") as HTMLInputElement | null
    if (input) input.value = ""
  }

  const buildFormData = (): FormData => {
    const fd = new FormData()
    fd.append("title", formData.title)
    fd.append("description", formData.description)
    fd.append("level", formData.division)
    fd.append("resourceType", "PAST_PAPER")
    fd.append("year", formData.year || "")
    fd.append("stage", formData.stage || "")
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

    if (!formData.title || !formData.division) {
      setError("Başlıq və səviyyə tələb olunur.")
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
        throw new Error("Məsələni saxlamaq olmadı.")
      }

      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Məsələni saxlamaq olmadı.")

      setModalOpen(false)
      setFormData((prev) => ({ ...prev, file: null }))
      setFilePreview(null)
      setUploadProgress(0)
      await fetchPastPapers()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Məsələni saxlamaq olmadı.")
      console.error(err)
    } finally {
      setSaving(false)
      setUploadProgress(0)
    }
  }

  const handleTogglePublish = async (paper: PastPaperRow) => {
    const newValue = !paper.isPublished
    try {
      const fd = new FormData()
      fd.append("title", paper.title)
      fd.append("description", paper.description || "")
      fd.append("level", paper.level)
      fd.append("resourceType", paper.resourceType)
      fd.append("year", paper.year ? String(paper.year) : "")
      fd.append("stage", paper.stage || "")
      fd.append("isPublished", String(newValue))

      const response = await fetch(`/api/resources/${paper.id}`, {
        method: "PUT",
        body: fd,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Nəşriyyət statusunu dəyişmək olmadı.")
      await fetchPastPapers()
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Nəşriyyət statusunu dəyişmək olmadı.")
    }
  }

  const handleDeletePastPaper = async (id: string) => {
    if (!window.confirm("Bu keçmiş məsələni silmək istədiyinizdən əminsiniz?")) return
    try {
      const response = await fetch(`/api/resources/${id}`, { method: "DELETE" })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Məsələni silmək olmadı.")
      await fetchPastPapers()
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Məsələni silmək olmadı.")
    }
  }

  useEffect(() => {
    fetchPastPapers()
    fetchYears()
  }, [fetchPastPapers, fetchYears])

  const stagesForYear = years.find((y) => y.id === formData.year)?.stages ?? []

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Keçmiş Məsələlər İdarəetməsi</h2>
          <p className="text-sm text-muted-foreground">
            Fizika olimpiadasının keçmiş imtahan mərhələlərini idarə edin.
            Səviyyəni seçərkən Junior, Senior və Hər iki səviyyə arasında
            3 variantsınız var.
          </p>
        </div>
        <Button onClick={handleAddPastPaper} className="w-auto">
          Yeni Keçmiş Məsələ Əlavə Et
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

      {/* Past papers table */}
      <Card>
        <CardHeader>
          <CardTitle>Keçmiş Məsələlər Cədvəli</CardTitle>
          <CardDescription>
            resourceType = PAST_PAPER olan bütün resurslar. Səviyyə filtrləməsi
            Junior / Senior / Hər iki səviyyə üzrə aparılır.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-input">
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Başlıq</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Səviyyə</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">İl</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Mərhələ</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Fayl</th>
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
                ) : pastPapers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir keçmiş məsələ tapılmadı
                    </td>
                  </tr>
                ) : (
                  pastPapers.map((paper) => (
                    <tr key={paper.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          <div className="h-10 w-10 rounded-lg flex items-center justify-center bg-surface-muted text-muted-foreground">
                            📄
                          </div>
                          <div>
                            <h3 className="font-medium text-foreground">{paper.title}</h3>
                            <p className="text-xs text-muted-foreground">{paper.description || ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className={LEVEL_BADGE[paper.level]}>
                          {LEVEL_LABEL[paper.level] || paper.level}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-muted-foreground">{paper.year || "-"}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-muted-foreground">{paper.stage || "-"}</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm">
                          <span className="font-medium text-foreground">
                            {paper.originalFilename || paper.fileUrl || "-"}
                          </span>
                          <br />
                          <span className="text-xs text-muted-foreground">
                            {formatBytes(paper.fileSize)}
                          </span>
                        </div>
                      </td>
                      <td className="text-center px-6 py-4">
                        <input
                          type="checkbox"
                          checked={paper.isPublished}
                          onChange={() => handleTogglePublish(paper)}
                          disabled={saving}
                          className={`ml-2 rounded border-input ${paper.isPublished ? "text-success" : ""}`}
                        />
                        <span className={`text-xs font-medium ml-2 ${paper.isPublished ? "text-success" : "text-muted-foreground"}`}>
                          {paper.isPublished ? "Nəşr olunub" : "Gizlənib"}
                        </span>
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
                        <button
                          onClick={() => handleEditPastPaper(paper)}
                          className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                          disabled={saving}
                        >
                          Redaktə
                        </button>
                        <button
                          onClick={() => handleDeletePastPaper(paper.id)}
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
                {modalType === "add" ? "Yeni Keçmiş Məsələ Əlavə Et" : "Keçmiş Məsələni Redaktə Et"}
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
                  placeholder="Məsələnin başlığı"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-description" className="text-sm font-medium text-muted-foreground">
                  Təsvif (isteyə bağlı)
                </Label>
                <textarea
                  id="modal-description"
                  name="description"
                  rows={3}
                  value={formData.description}
                  onChange={handleFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  placeholder="Məsələ haqqında qısa təsvif"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="modal-division" className="text-sm font-medium text-muted-foreground">
                  Səviyyə (3 variantsı)
                </Label>
                <Select
                  id="modal-division"
                  name="division"
                  required
                  value={formData.division}
                  onChange={(e) => handleDivisionChange(e.target.value)}
                  className="w-full"
                >
                  {DIVISION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Junior → JUNIOR (BOTH də daxil)· Senior → SENIOR (BOTH də daxil)·
                  Hər iki səviyyə → yalnız BOTH
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="modal-year" className="text-sm font-medium text-muted-foreground">
                    İl (isteyə bağlı)
                  </Label>
                  <Select
                    id="modal-year"
                    name="year"
                    value={formData.year}
                    onChange={handleFormChange}
                    className="w-full"
                  >
                    <option value="">İl seçin</option>
                    {years.map((year) => (
                      <option key={year.id} value={year.id}>
                        {year.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="modal-stage" className="text-sm font-medium text-muted-foreground">
                    Mərhələ (isteyə bağlı)
                  </Label>
                  <Select
                    id="modal-stage"
                    name="stage"
                    value={formData.stage}
                    onChange={handleFormChange}
                    disabled={!formData.year}
                    className="w-full"
                  >
                    <option value="">Mərhələ seçin</option>
                    {stagesForYear.map((stage) => (
                      <option key={stage.id} value={stage.stage}>
                        {stage.stage}
                      </option>
                    ))}
                  </Select>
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
                    onChange={(e) => setFormData({ ...formData, isPublished: e.target.checked })}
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
