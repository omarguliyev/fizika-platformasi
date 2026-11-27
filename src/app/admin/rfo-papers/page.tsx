"use client";

"use client";

import { useState, useEffect } from "react"
import { Label } from "@/components/ui/input"

type RFOFile = { name: string; url: string; type: string }
type RFOStage = {
  id: string
  yearId: string
  stage: string
  description: string | null
  isActive: boolean
}
type RFOYear = {
  id: string
  year: number
  label: string
  files: string | null
  isActive: boolean
  stages: RFOStage[]
}

export default function AdminRFOPosts() {
  const [years, setYears] = useState<RFOYear[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"addYear" | "editYear" | "addStage" | "editStage">("addYear")
  const [formData, setFormData] = useState({
    year: "",
    label: "",
    isActive: true,
    files: "[]", // JSON array of file objects
  })
  const [stageFormData, setStageFormData] = useState({
    yearId: "",
    stage: "",
    description: "",
    isActive: true,
  })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingStageId, setEditingStageId] = useState<string | null>(null)

  // Fetch years from API
  const fetchYears = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/rfo-years`)
      if (!response.ok) throw new Error("İmtahan illərini yükləmək olmadı.")
      const data = await response.json()
      setYears(Array.isArray(data) ? data : [])
    } catch (err) {
      setError("İmtahan illərini yükləmək olmadı.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // Handle adding a year
  const handleAddYear = () => {
    setModalType("addYear")
    setFormData({
      year: "",
      label: "",
      isActive: true,
      files: "[]",
    })
    setEditingId(null)
    setModalOpen(true)
  }

  // Handle editing a year
  const handleEditYear = (year: RFOYear) => {
    setModalType("editYear")
    setFormData({
      year: String(year.year),
      label: year.label || "",
      isActive: year.isActive ?? true,
      files: year.files || "[]",
    })
    setEditingId(year.id)
    setModalOpen(true)
  }

  // Handle adding a stage
  const handleAddStage = (yearId: string) => {
    setModalType("addStage")
    setStageFormData({
      yearId,
      stage: "",
      description: "",
      isActive: true,
    })
    setEditingStageId(null)
    setModalOpen(true)
  }

  // Handle editing a stage
  const handleEditStage = (stage: RFOStage) => {
    setModalType("editStage")
    setStageFormData({
      yearId: stage.yearId,
      stage: stage.stage || "",
      description: stage.description || "",
      isActive: stage.isActive ?? true,
    })
    setEditingStageId(stage.id)
    setModalOpen(true)
  }

  // Handle form input change for year
  const handleYearFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  // Handle form input change for stage
  const handleStageFormChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setStageFormData((prev) => ({ ...prev, [name]: value }))
  }

  // Handle year form submit
  const handleYearFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const yearData = {
        ...formData,
        year: parseInt(formData.year),
        label: formData.label.trim() || formData.year,
        files: JSON.stringify(JSON.parse(formData.files)),
      }

      let response: Response | null = null
      if (modalType === "addYear") {
        response = await fetch("/api/rfo-years", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            year: yearData.year,
            label: yearData.label,
            isActive: yearData.isActive,
            files: yearData.files,
          }),
        })
      } else if (modalType === "editYear" && editingId) {
        response = await fetch(`/api/rfo-years/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            year: yearData.year,
            label: yearData.label,
            isActive: yearData.isActive,
            files: yearData.files,
          }),
        })
      }

      if (!response) {
        throw new Error("İmtiyazlı əməliyyat")
      }
      if (!response.ok) throw new Error("İli saxlamaq olmadı.")
      await response.json()
      setModalOpen(false)
      fetchYears() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("İli saxlamaq olmadı.")
    }
  }

  // Handle stage form submit
  const handleStageFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const stageData = {
        ...stageFormData,
      }

      let response: Response | null = null
      if (modalType === "addStage") {
        response = await fetch("/api/rfo-stages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            yearId: stageData.yearId,
            stage: stageData.stage,
            description: stageData.description,
            isActive: stageData.isActive,
          }),
        })
      } else if (modalType === "editStage" && editingStageId) {
        response = await fetch(`/api/rfo-stages/${editingStageId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            yearId: stageData.yearId,
            stage: stageData.stage,
            description: stageData.description,
            isActive: stageData.isActive,
          }),
        })
      }

      if (!response) {
        throw new Error("İmtiyazlı əməliyyat")
      }
      if (!response.ok) throw new Error("Mərhələni saxlamaq olmadı.")
      await response.json()
      setModalOpen(false)
      fetchYears() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("Mərhələni saxlamaq olmadı.")
    }
  }

  // Handle delete year
  const handleDeleteYear = async (id: string) => {
    if (
      !window.confirm(
        "Bu ili silmək istədiyinizdən əminsiniz? Bu ili associé bütün mərhələlər də silinəcək.",
      )
    )
      return
    try {
      const response = await fetch(`/api/rfo-years/${id}`, {
        method: "DELETE",
      })
      if (!response.ok) throw new Error("İli silmək olmadı.")
      await response.json()
      fetchYears() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("İli silmək olmadı.")
    }
  }

  // Handle delete stage
  const handleDeleteStage = async (id: string) => {
    if (!window.confirm("Bu mərhələni silmək istədiyinizdən əminsiniz?")) return
    try {
      const response = await fetch(`/api/rfo-stages/${id}`, {
        method: "DELETE",
      })
      if (!response.ok) throw new Error("Mərhələni silmək olmadı.")
      await response.json()
      fetchYears() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("Mərhələni silmək olmadı.")
    }
  }

  // Initial fetch
  useEffect(() => {
    let active = true
    fetch("/api/rfo-years")
      .then(async (response) => {
        if (!response.ok) throw new Error("İmtahan illərini yükləmək olmadı.")
        return response.json()
      })
      .then((data) => {
        if (active) setYears(Array.isArray(data) ? data : [])
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError("İmtahan illərini yükləmək olmadı")
        console.error(reason)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Keçmiş Məsələlərin İdarə Edilməsi</h2>
          <p className="text-sm text-muted-foreground">
            İmtahan illərini və mərhələlərini idarə edin.
          </p>
        </div>
        <div className="flex space-x-3">
          <button
            onClick={handleAddYear}
            className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors"
          >
            Yeni İl Əlavə Et
          </button>
        </div>
      </div>

      {/* Years table */}
      <div className="bg-surface rounded-xl shadow-md border border-input">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-input">
                <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                  İl
                </th>
                <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                  Mərhələlər
                </th>
                <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                  Fayllar
                </th>
                <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">
                  Əməliyyatlar
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-input">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-4 text-center">
                    Yüklənir...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={4} className="px-6 py-4 text-center text-destructive">
                    {error}
                  </td>
                </tr>
              ) : years.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-4 text-center text-muted-foreground">
                    Heç bir il tapılmadı
                  </td>
                </tr>
              ) : (
                years.map((year) => (
                  <tr key={year.id} className="hover:bg-accent/50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-surface-muted text-muted-foreground">
                          📅
                        </div>
                        <div>
                          <h3 className="font-medium text-foreground">{year.year}</h3>
                          <p className="text-xs text-muted-foreground">{year.label}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-2">
                        {Array.isArray(year.stages) && year.stages.length > 0 ? (
                          year.stages.map((stage) => (
                            <div key={stage.id} className="mb-1 flex items-center gap-2">
                              <span className="px-2 py-1 rounded-lg bg-surface-muted text-muted-foreground text-xs font-medium">
                                {stage.stage}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleEditStage(stage)}
                                className="text-xs text-accent underline hover:text-accent-foreground"
                              >
                                Redaktə
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStage(stage.id)}
                                className="text-xs text-destructive underline hover:text-destructive"
                              >
                                Sil
                              </button>
                            </div>
                          ))
                        ) : (
                          <span className="text-sm text-muted-foreground">Mərhəla yoxdur</span>
                        )}
                        {/* Button to add stage */}
                        <button
                          onClick={() => handleAddStage(year.id)}
                          className="text-xs text-accent underline hover:text-accent-foreground"
                        >
                          Mərhəla Əlavə Et
                        </button>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="space-y-2">
                        {parseYearFiles(year.files).length > 0 ? (
                          parseYearFiles(year.files).map((file, index) => (
                            <span key={`${file.url}-${index}`} className="px-2 py-1 rounded-lg bg-surface-muted text-muted-foreground text-xs mr-1 mb-1">
                              {file.name || `Fayl ${index + 1}`}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-muted-foreground">Fayl yoxdur</span>
                        )}
                        {/* Button to add file */}
                        <button
                          onClick={() => {
                            // We'll open a modal to add file URL - for simplicity, we'll just prompt
                            const fileName = prompt("Fayl adını daxil edin (məsələn: imtahan.pdf):")
                            const fileUrl = prompt("Fayl URL-ini daxil edin:")
                            const fileType = prompt("Fayl növünü daxil edin (PDF, VIDEO, vb.):")
                            if (fileName && fileUrl && fileType) {
                              const newFile = { name: fileName, url: fileUrl, type: fileType }
                              const currentFiles = parseYearFiles(year.files)
                              const updatedFiles = [...currentFiles, newFile]
                              // Update the year's files via API
                              fetch(`/api/rfo-years/${year.id}`, {
                                method: "PUT",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  files: updatedFiles,
                                }),
                              }).then(() => {
                                fetchYears() // Refresh
                              }).catch(err => {
                                console.error(err)
                                alert("Faylav əlavə edilə bilmədi")
                              })
                            }
                          }}
                          className="text-xs text-accent underline hover:text-accent-foreground"
                        >
                          Fayl Əlavə Et
                        </button>
                      </div>
                    </td>
                    <td className="text-center px-6 py-4 space-x-3">
                      <div className="flex justify-center space-x-2">
                        <button
                          onClick={() => handleEditYear(year)}
                          className="px-3 py-1 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
                        >
                          Redaktə
                        </button>
                        <button
                          onClick={() => handleDeleteYear(year.id)}
                          className="px-3 py-1 rounded-md border border-destructive/50 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                        >
                          Sil
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal for adding/editing year */}
      {modalOpen && modalType.startsWith("addYear") && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">Yeni İl Əlavə Et</h2>
            <form onSubmit={handleYearFormSubmit} className="space-y-4">
              <div>
                <Label htmlFor="modal-year" className="text-sm font-medium text-muted-foreground">
                  İl
                </Label>
                <input
                  id="modal-year"
                  name="year"
                  type="number"
                  required
                  value={formData.year}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-label" className="text-sm font-medium text-muted-foreground">
                  Etiket
                </Label>
                <input
                  id="modal-label"
                  name="label"
                  type="text"
                  value={formData.label}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-files" className="text-sm font-medium text-muted-foreground">
                  Fayllar (JSON array, isteyə bağlı)
                </Label>
                <textarea
                  id="modal-files"
                  name="files"
                  rows={3}
                  value={formData.files}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  placeholder='[{"name": "imtahan.pdf", "url": "https://example.com/imtahan.pdf", "type": "PDF"}]'
                />
              </div>
              <div>
                <Label htmlFor="modal-isActive" className="text-sm font-medium text-muted-foreground">
                  Aktiv
                </Label>
                <input
                  id="modal-isActive"
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={e => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded border-input"
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Ləğv Et
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors"
                >
                  Əlavə Et
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal for editing year */}
      {modalOpen && modalType === "editYear" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">İli Redaktə Et</h2>
            <form onSubmit={handleYearFormSubmit} className="space-y-4">
              <div>
                <Label htmlFor="modal-year" className="text-sm font-medium text-muted-foreground">
                  İl
                </Label>
                <input
                  id="modal-year"
                  name="year"
                  type="number"
                  required
                  value={formData.year}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-label" className="text-sm font-medium text-muted-foreground">
                  Etiket
                </Label>
                <input
                  id="modal-label"
                  name="label"
                  type="text"
                  value={formData.label}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-files" className="text-sm font-medium text-muted-foreground">
                  Fayllar (JSON array, isteyə bağlı)
                </Label>
                <textarea
                  id="modal-files"
                  name="files"
                  rows={3}
                  value={formData.files}
                  onChange={handleYearFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  placeholder='[{"name": "imtahan.pdf", "url": "https://example.com/imtahan.pdf", "type": "PDF"}]'
                />
              </div>
              <div>
                <Label htmlFor="modal-isActive" className="text-sm font-medium text-muted-foreground">
                  Aktiv
                </Label>
                <input
                  id="modal-isActive"
                  type="checkbox"
                  checked={formData.isActive}
                  onChange={e => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded border-input"
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Ləğv Et
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors"
                >
                  Yadda Saxla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal for adding stage */}
      {modalOpen && modalType === "addStage" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">Yeni Mərhəla Əlavə Et</h2>
            <form onSubmit={handleStageFormSubmit} className="space-y-4">
              <div>
                <Label htmlFor="modal-stage" className="text-sm font-medium text-muted-foreground">
                  Mərhəla
                </Label>
                <input
                  id="modal-stage"
                  name="stage"
                  type="text"
                  required
                  value={stageFormData.stage}
                  onChange={handleStageFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-description" className="text-sm font-medium text-muted-foreground">
                  Təsvif (isteyə bağlı)
                </Label>
                <textarea
                  id="modal-description"
                  name="description"
                  rows={3}
                  value={stageFormData.description}
                  onChange={handleStageFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-isActive" className="text-sm font-medium text-muted-foreground">
                  Aktiv
                </Label>
                <input
                  id="modal-isActive"
                  type="checkbox"
                  checked={stageFormData.isActive}
                  onChange={e => setStageFormData({ ...stageFormData, isActive: e.target.checked })}
                  className="rounded border-input"
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Ləğv Et
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors"
                >
                  Əlavə Et
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal for editing stage */}
      {modalOpen && modalType === "editStage" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">Mərhələni Redaktə Et</h2>
            <form onSubmit={handleStageFormSubmit} className="space-y-4">
              <div>
                <Label htmlFor="modal-stage" className="text-sm font-medium text-muted-foreground">
                  Mərhəla
                </Label>
                <input
                  id="modal-stage"
                  name="stage"
                  type="text"
                  value={stageFormData.stage}
                  onChange={handleStageFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-description" className="text-sm font-medium text-muted-foreground">
                  Təsvif (isteyə bağlı)
                </Label>
                <textarea
                  id="modal-description"
                  name="description"
                  rows={3}
                  value={stageFormData.description}
                  onChange={handleStageFormChange}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>
              <div>
                <Label htmlFor="modal-isActive" className="text-sm font-medium text-muted-foreground">
                  Aktiv
                </Label>
                <input
                  id="modal-isActive"
                  type="checkbox"
                  checked={stageFormData.isActive}
                  onChange={e => setStageFormData({ ...stageFormData, isActive: e.target.checked })}
                  className="rounded border-input"
                />
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Ləğv Et
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-accent text-accent-foreground rounded-lg font-medium hover:bg-accent/90 transition-colors"
                >
                  Yadda Saxla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

function parseYearFiles(value: string | null): RFOFile[] {
  if (!value) return []
  try {
    const files: unknown = JSON.parse(value)
    if (!Array.isArray(files)) return []
    return files.filter((file): file is RFOFile =>
      typeof file === "object" &&
      file !== null &&
      "name" in file &&
      typeof file.name === "string" &&
      "url" in file &&
      typeof file.url === "string" &&
      "type" in file &&
      typeof file.type === "string"
    )
  } catch {
    return []
  }
}
