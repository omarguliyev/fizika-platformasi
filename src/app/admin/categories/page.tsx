"use client"

"use client"

import { useState, useEffect } from "react"

import { Card, CardContent, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

type CategoryRow = {
  id: string
  name: string
  type: string
  description: string | null
}

const TYPE_LABEL: Record<string, string> = {
  TOPIC: "Mövzu",
  RESOURCE_TYPE: "Resurs növü",
  LEVEL: "Səviyyə",
  OTHER: "Digər",
}

const TYPE_BADGE: Record<string, string> = {
  TOPIC: "bg-surface-info border-info/20 text-info",
  RESOURCE_TYPE: "bg-surface-muted border-border text-muted-foreground",
  LEVEL: "bg-surface-success border-success/20 text-success",
  OTHER: "bg-surface-muted border-border text-muted-foreground",
}

export default function AdminCategories() {
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    type: "",
    search: "",
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"add" | "edit">("add")
  const [formData, setFormData] = useState({
    name: "",
    type: "",
    description: "",
  })
  const [editingId, setEditingId] = useState<string | null>(null)

  // Fetch categories from API
  const fetchCategories = async () => {
    setLoading(true)
    setError(null)
    try {
      const queryParams = new URLSearchParams()
      if (filters.type) queryParams.append("type", filters.type)
      if (filters.search) queryParams.append("search", filters.search)

      const response = await fetch(`/api/categories?${queryParams.toString()}`)
      if (!response.ok) throw new Error("Kateqoriyaları yükləmək olmadı.")
      const data = await response.json()
      setCategories(Array.isArray(data) ? data : [])
    } catch (err) {
      setError("Kateqoriyaları yükləmək olmadı.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  // Handle filter changes
  const handleFilterChange = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    const { name, value } = e.target
    setLoading(true)
    setError(null)
    setFilters((prev) => ({ ...prev, [name]: value }))
  }

  // Handle search input
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLoading(true)
    setError(null)
    setFilters((prev) => ({ ...prev, search: e.target.value }))
  }

  // Open add modal
  const handleAddCategory = () => {
    setModalType("add")
    setFormData({ name: "", type: "", description: "" })
    setEditingId(null)
    setModalOpen(true)
  }

  // Open edit modal
  const handleEditCategory = (category: CategoryRow) => {
    setModalType("edit")
    setFormData({
      name: category.name || "",
      type: category.type || "",
      description: category.description || "",
    })
    setEditingId(category.id)
    setModalOpen(true)
  }

  // Handle form input change
  const handleFormChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  // Handle form submit
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const categoryData = { ...formData }

      let response: Response
      if (modalType === "add") {
        response = await fetch("/api/categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(categoryData),
        })
      } else if (modalType === "edit" && editingId) {
        response = await fetch(`/api/categories/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(categoryData),
        })
      } else {
        throw new Error("Kateqoriyanı saxlamaq olmadı.")
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || "Kateqoriyanı saxlamaq olmadı.")
      }
      await response.json()
      setModalOpen(false)
      fetchCategories() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("Kateqoriyanı saxlamaq olmadı.")
    }
  }

  // Handle delete category
  const handleDeleteCategory = async (id: string) => {
    if (
      !window.confirm("Bu kateqoriyanı silmək istədiyinizdən əminsiniz?")
    )
      return
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: "DELETE",
      })
      if (!response.ok) throw new Error("Kateqoriyanı silmək olmadı.")
      await response.json()
      fetchCategories() // Refresh the list
    } catch (err) {
      console.error(err)
      alert("Kateqoriyanı silmək olmadı.")
    }
  }

  // Refetch when filters change
  useEffect(() => {
    let active = true
    const queryParams = new URLSearchParams()
    if (filters.type) queryParams.append("type", filters.type)
    if (filters.search) queryParams.append("search", filters.search)

    fetch(`/api/categories?${queryParams.toString()}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Kateqoriyaları yükləmək olmadı.")
        return response.json()
      })
      .then((data) => {
        if (active) setCategories(Array.isArray(data) ? data : [])
      })
      .catch((reason: unknown) => {
        if (!active) return
        setError("Kateqoriyaları yükləmək olmadı")
        console.error(reason)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [filters.type, filters.search])

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Kateqoriyalar İdarəetməsi</h2>
          <p className="text-sm text-muted-foreground">
            Mövzu, resurs növü və səviyyə kateqoriyalarını yaradın və redaktə edin.
          </p>
        </div>
        <Button onClick={handleAddCategory} className="w-auto">
          Yeni Kateqoriya Əlavə Et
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
            <div className="relative w-full md:w-64">
              <Input
                type="text"
                placeholder="Axtarış..."
                value={filters.search}
                onChange={handleSearchChange}
                className="w-full pl-10"
              />
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <svg
                  className="w-4 h-4 text-muted-foreground"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z"
                  />
                </svg>
              </div>
            </div>
            <div className="flex-1 md:w-auto space-x-4">
              <Select
                name="type"
                value={filters.type}
                onChange={handleFilterChange}
                className="w-full max-w-md"
              >
                <option value="">Tip seçin</option>
                <option value="TOPIC">Mövzu</option>
                <option value="RESOURCE_TYPE">Resurs növü</option>
                <option value="LEVEL">Səviyyə</option>
                <option value="OTHER">Digər</option>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Categories table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-input">
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    Kateqoriya Adı
                  </th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    Tip
                  </th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    Təsvif
                  </th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">
                    Əməliyyatlar
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-input">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center">
                      Yüklənir...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-destructive">
                      {error}
                    </td>
                  </tr>
                ) : categories.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir kateqoriya tapılmadı
                    </td>
                  </tr>
                ) : (
                  categories.map((category) => (
                    <tr key={category.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-surface-muted text-muted-foreground">
                            {getCategoryIcon(category.type)}
                          </div>
                          <div>
                            <h3 className="font-medium text-foreground">
                              {category.name}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {category.description || ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className={`text-xs ${TYPE_BADGE[category.type]}`}>
                          {TYPE_LABEL[category.type] || category.type}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        {category.description ? (
                          <span className="text-sm text-muted-foreground">
                            {category.description}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
                        <button
                          onClick={() => handleEditCategory(category)}
                          className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
                        >
                          Redaktə
                        </button>
                        <button
                          onClick={() => handleDeleteCategory(category.id)}
                          className="px-3 py-1.5 rounded-md border border-destructive/50 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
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

      {/* Modal for adding/editing category */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">
              {modalType === "add" ? "Yeni Kateqoriya Əlavə Et" : "Kateqoriyanı Redaktə Et"}
            </h2>
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <Label htmlFor="modal-name" className="text-sm font-medium text-muted-foreground">
                  Kateqoriya Adı
                </Label>
                <Input
                  id="modal-name"
                  name="name"
                  type="text"
                  required
                  value={formData.name}
                  onChange={handleFormChange}
                  className="w-full"
                />
              </div>
              <div>
                <Label htmlFor="modal-type" className="text-sm font-medium text-muted-foreground">
                  Tip
                </Label>
                <Select
                  id="modal-type"
                  name="type"
                  required
                  value={formData.type}
                  onChange={handleFormChange}
                  className="w-full"
                >
                  <option value="">Tip seçin</option>
                  <option value="TOPIC">Mövzu</option>
                  <option value="RESOURCE_TYPE">Resurs növü</option>
                  <option value="LEVEL">Səviyyə</option>
                  <option value="OTHER">Digər</option>
                </Select>
              </div>
              <div>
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
                />
              </div>
              <div className="flex justify-end space-x-3 mt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
                >
                  Ləğv Et
                </button>
                <Button type="submit" className="w-auto">
                  {modalType === "add" ? "Əlavə Et" : "Yadda Saxla"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

// Helper functions
function getCategoryIcon(type: string): React.ReactNode {
  switch (type) {
    case "TOPIC":
      return <span role="img" aria-label="mövzu">📚</span>
    case "RESOURCE_TYPE":
      return <span role="img" aria-label="resurs növü">📂</span>
    case "LEVEL":
      return <span role="img" aria-label="səviyyə">📊</span>
    default:
      return <span role="img" aria-label="etichet">🏷️</span>
  }
}
