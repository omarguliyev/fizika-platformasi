"use client"

import { useState, useEffect, useCallback } from "react"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

type UserRow = {
  id: string
  email: string | null
  username: string | null
  level: string | null
  xp: number
  role: string
  createdAt: string
  isBanned: boolean
  canManage: boolean
}

const ROLE_LABEL: Record<string, string> = {
  admin: "Administrator",
  user: "İstifadəçi",
}

const ROLE_BADGE: Record<string, string> = {
  admin: "bg-surface-info border-info/20 text-info",
  user: "bg-surface-muted border-border text-muted-foreground",
}

const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: "Junior",
  SENIOR: "Senior",
  BOTH: "Hər iki səviyyə",
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "-"
  try {
    return new Date(value).toLocaleDateString("az-AZ")
  } catch {
    return "-"
  }
}

export default function AdminUsers() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [modalOpen, setModalOpen] = useState(false)
  const [modalAction, setModalAction] = useState<"ban" | "unban" | "delete">("ban")
  const [targetUser, setTargetUser] = useState<UserRow | null>(null)
  const [saving, setSaving] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const queryParams = new URLSearchParams({ limit: "1000" })
      const response = await fetch(`/api/users/admin?${queryParams.toString()}`)
      if (!response.ok) throw new Error("İstifadəçiləri yükləmək olmadı.")
      const data = await response.json()
      const rows = Array.isArray(data.data) ? data.data : []
      setUsers(
        rows
          .filter((u: UserRow) => u.role !== "admin")
          .map((u: UserRow) => ({
            ...u,
            level: u.level === null ? "-" : (LEVEL_LABEL[u.level] ?? u.level),
          }))
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "İstifadəçiləri yükləmək olmadı.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [])

  const filteredUsers = users.filter(
    (u) =>
      !search ||
      u.email?.toLowerCase().includes(search.toLowerCase()) ||
      u.username?.toLowerCase().includes(search.toLowerCase()) ||
      u.role.toLowerCase().includes(search.toLowerCase()),
  )

  const openBan = (user: UserRow) => {
    setModalAction("ban")
    setTargetUser(user)
    setModalOpen(true)
  }

  const openUnban = (user: UserRow) => {
    setModalAction("unban")
    setTargetUser(user)
    setModalOpen(true)
  }

  const openDelete = (user: UserRow) => {
    setModalAction("delete")
    setTargetUser(user)
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    setTargetUser(null)
  }

  const handleModalSubmit = async () => {
    if (!targetUser) return
    setSaving(true)
    try {
      const response = await fetch("/api/users/admin", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: targetUser.id, action: modalAction }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Əməliyyat yerinə yetirilmədi.")
      closeModal()
      await fetchUsers()
    } catch (err) {
      alert(err instanceof Error ? err.message : "Əməliyyat yerinə yetirilmədi.")
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    void fetchUsers()
  }, [fetchUsers])

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">İstifadəçilər İdarəetməsi</h2>
          <p className="text-sm text-muted-foreground">
            Platformadakı bütün istifadəçiləri yoxlayın və idarə edin — bloklama,
            daba-zamanlı silmə və funksional statusları.
          </p>
        </div>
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

      {/* Search */}
      <Card>
        <CardContent className="p-4">
          <div className="relative w-full max-w-md">
            <Input
              id="admin-users-search"
              type="text"
              placeholder="Axtarış (e-poçt, istifadəçi adı, rolu)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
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
        </CardContent>
      </Card>

      {/* Users table */}
      <Card>
        <CardHeader>
          <CardTitle>İstifadəçi Siyahısı</CardTitle>
          <CardDescription>
            Ümumi {users.length} istifadəçi · {filteredUsers.length} göstərilir
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-input">
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    E-poçt
                  </th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    İstifadəçi Adı
                  </th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    Səviyyə
                  </th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">
                    Rol
                  </th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">
                    Status
                  </th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">
                    Əməliyyatlar
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-input">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center">
                      <Loading label="Yüklənir..." />
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-destructive">
                      {error}
                    </td>
                  </tr>
                ) : filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir istifadəçi tapılmadı
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="hover:bg-accent/50 transition-colors"
                    >
                      <td className="px-6 py-4">
                        <div className="text-sm font-medium text-foreground">
                          {user.email || "-"}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="text-sm">
                          <span className="font-medium text-foreground">
                            {user.username || "-"}
                          </span>
                          <br />
                          <span className="text-xs text-muted-foreground">
                            ID: {user.id.slice(0, 8)}…
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className="text-xs">
                          {user.level}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <Badge
                          variant="outline"
                          className={`text-xs ${ROLE_BADGE[user.role] || ROLE_BADGE.user}`}
                        >
                          {ROLE_LABEL[user.role] || user.role}
                        </Badge>
                      </td>
                      <td className="text-center px-6 py-4">
                        <Badge
                          variant="outline"
                          className={`text-xs ${user.isBanned ? "bg-surface-destructive border-destructive/20 text-destructive" : "bg-surface-success border-success/20 text-success"}`}
                        >
                          {user.isBanned ? "Bloklanıb" : "Aktiv"}
                        </Badge>
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
                        {!user.isBanned && user.canManage && (
                          <button
                            onClick={() => openBan(user)}
                            className="px-3 py-1.5 rounded-md border border-destructive/50 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
                            disabled={saving}
                          >
                            Blokla
                          </button>
                        )}
                        {user.isBanned && user.canManage && (
                          <button
                            onClick={() => openUnban(user)}
                            className="px-3 py-1.5 rounded-md border border-success/50 text-xs font-medium text-success hover:bg-success/10 transition-colors disabled:opacity-50"
                            disabled={saving}
                          >
                            Bloku aç
                          </button>
                        )}
                        {user.canManage && (
                          <button
                            onClick={() => openDelete(user)}
                            className="px-3 py-1.5 rounded-md border border-destructive/50 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors disabled:opacity-50"
                            disabled={saving}
                          >
                            Sil
                          </button>
                        )}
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
      {modalOpen && targetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-foreground mb-4">
              {modalAction === "delete"
                ? "İstifadəçini Sil"
                : modalAction === "ban"
                ? "İstifadəçini Blokla"
                : "İstifadəçinin Blokunu Aç"}
            </h2>
            <div className="mb-4">
              <p className="text-sm font-medium text-foreground">
                {targetUser.username || targetUser.email || "İstifadəçi"}
              </p>
              <p className="text-xs text-muted-foreground">
                {targetUser.email || "-"} · {ROLE_LABEL[targetUser.role] || targetUser.role}
              </p>
            </div>
            <div className={`rounded-lg p-3 border ${modalAction === "delete" ? "border-destructive/50 bg-destructive/10" : "border-info/20 bg-info/10"} text-sm ${modalAction === "delete" ? "text-destructive" : "text-info"}`}>
              {modalAction === "delete"
                ? "Bu istifadəçini silmək əməliyyatı geri qaytarılmır. İstifadəçiyə aid bütün göndərişlər və əlaqəli qeydlər də silinəcək."
                : modalAction === "ban"
                ? "İstifadəçi bloklandıqda hesabı 1000 saat müddətinə deaktiv olacaq."
                : "İstifadəçinin bloku açılacaq və hesabı yenidən aktivləşdiriləcək."}
            </div>
            <div className="flex justify-end space-x-3 mt-6">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors disabled:opacity-50"
                disabled={saving}
              >
                Ləğv et
              </button>
              <Button
                type="button"
                onClick={handleModalSubmit}
                disabled={saving}
                variant={
                  modalAction === "delete" ? "destructive" : modalAction === "ban" ? "destructive" : "success"
                }
                className="w-auto"
              >
                {saving ? "Gözləyin..." : modalAction === "delete" ? "Sil" : modalAction === "ban" ? "Blokla" : "Bloku aç"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Loading({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2">
      <div className="flex gap-1">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-full bg-muted h-4 w-4 animate-[1.4s_ease-in-out_alternate-infinite]"
            style={animationDelay(i)}
          ></div>
        ))}
      </div>
      {label && <span className="text-sm text-muted-foreground">{label}</span>}
    </div>
  )
}

function animationDelay(i: number) {
  const delays = { 1: "200ms", 2: "400ms", 3: "600ms" }
  return { animationDelay: delays[i as keyof typeof delays] ?? "0ms" }
}
