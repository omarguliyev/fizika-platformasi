"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Select, Label, Input } from "@/components/ui/input"
import { Loading, EmptyState } from "@/components/ui/loading"
import { PastPapersLogo } from "@/components/resources/past-papers-logo"

type RFOYear = {
  id: string
  year: number
  label: string
  stages: { id: string; yearId: string; stage: string }[]
}

type PastPaper = {
  id: string
  title: string
  description: string | null
  year: number | null
  stage: string | null
  level: string
  resourceType: string
  fileUrl: string | null
  category?: string | null
}

interface PastPapersBrowserProps {
  levelOverride?: "JUNIOR" | "SENIOR"
  divisionLabel?: string
}

export default function PastPapersBrowser({
  levelOverride,
  divisionLabel,
}: PastPapersBrowserProps = {}) {
  const [years, setYears] = useState<RFOYear[]>([])
  const [pastPapers, setPastPapers] = useState<PastPaper[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    yearId: "",
    stageId: "",
    level: levelOverride ?? "",
    search: "",
  })

  // Fetch years (with stages) from the DB via /api/rfo-years
  const fetchYears = useCallback(async () => {
    try {
      const res = await fetch("/api/rfo-years")
      if (!res.ok) throw new Error("İllər yüklənərkən xəta baş verdi")
      setYears(await res.json())
    } catch (err) {
      setError(err instanceof Error ? err.message : "İllər yüklənərkən xəta baş verdi")
    }
  }, [])

  // Fetch past papers based on the selected filters
  const fetchPapers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.append("resourceType", "PAST_PAPER")

      let yearValue = ""
      let stageValue = ""
      if (filters.yearId) {
        const selectedYear = years.find((y) => y.id === filters.yearId)
        yearValue = selectedYear ? selectedYear.year.toString() : ""
      }
      if (filters.stageId) {
        const selectedYear = years.find((y) => y.id === filters.yearId)
        const stage = selectedYear?.stages.find((s) => s.id === filters.stageId)
        stageValue = stage ? stage.stage : ""
      }

      if (yearValue) params.append("year", yearValue)
      if (stageValue) params.append("stage", stageValue)
      if (filters.level) params.append("level", filters.level)
      if (filters.search) params.append("search", filters.search)

      const res = await fetch(`/api/resources?${params.toString()}`)
      if (!res.ok) throw new Error("Məsələlər yüklənərkən xəta baş verdi")
      const payload = await res.json()
      const papers = Array.isArray(payload) ? payload : payload?.data ?? []
      setPastPapers(papers)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Məsələlər yüklənərkən xəta baş verdi")
    } finally {
      setLoading(false)
    }
  }, [years, filters.yearId, filters.stageId, filters.level, filters.search])

  useEffect(() => {
    void Promise.resolve().then(fetchYears)
  }, [fetchYears])

  useEffect(() => {
    void Promise.resolve().then(fetchPapers)
  }, [fetchPapers])

  const stagesForYear = years.find((y) => y.id === filters.yearId)?.stages ?? []

  const handleYearChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setFilters((prev) => ({ ...prev, yearId: e.target.value, stageId: "" }))
  }

  const handleStageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setFilters((prev) => ({ ...prev, stageId: e.target.value }))
  }

  const handleLevelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setFilters((prev) => ({ ...prev, level: e.target.value }))
  }

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFilters((prev) => ({ ...prev, search: e.target.value }))
  }

  const levelLabel = (l?: string | null) => {
    if (l === "JUNIOR") return "Junior"
    if (l === "SENIOR") return "Senior"
    if (l === "BOTH") return "Hər iki səviyyə"
    return l || "-"
  }

  const levelBadge = (l?: string | null) => {
    switch (l) {
      case "JUNIOR": return "bg-surface-success border-success/20 text-success rounded-full border px-2 py-0.5 font-semibold"
      case "SENIOR": return "bg-surface-info border-info/20 text-info rounded-full border px-2 py-0.5 font-semibold"
      case "BOTH": return "bg-surface-warning border-warning/20 text-warning rounded-full border px-2 py-0.5 font-semibold"
      default: return "border border-input text-muted-foreground rounded-full border px-2 py-0.5 font-semibold"
    }
  }

  const hasAnyFilter =
    filters.yearId || filters.stageId || filters.level || filters.search

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center py-24">
        <Loading label="Yüklənir" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center py-24">
        <EmptyState
          title="Xəta"
          description={error}
          action={
            <Button variant="default" onClick={fetchPapers}>
              Yenidən cəhd et
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="flex items-center gap-3">
          <PastPapersLogo className="h-12 w-12" />
          <div>
            <h2 className="text-2xl font-bold text-foreground">
              {divisionLabel ? `${divisionLabel} Keçmiş Məsələləri` : "Keçmiş Olimpiada Məsələləri"}
            </h2>
            <p className="text-sm text-muted-foreground">
              Azərbaycan Respublikası Fənn Olimpiadasının keçmiş illərindən fisika məsələləri
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/resources">
            <Button variant="outline" size="sm">
              ← Bütün resurslara
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="grid md:grid-cols-12 gap-4 items-start">
        <div className="md:col-span-3">
          <Label htmlFor="year-select">İl</Label>
          <Select
            id="year-select"
            value={filters.yearId}
            onChange={handleYearChange}
          >
            <option value="">Bütün illər</option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="md:col-span-3">
          <Label htmlFor="stage-select">Mərhələ</Label>
          <Select
            id="stage-select"
            value={filters.stageId}
            onChange={handleStageChange}
            disabled={!filters.yearId}
          >
            <option value="">Mərhələ seçin</option>
            {stagesForYear.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.stage}
              </option>
            ))}
          </Select>
        </div>
        {!levelOverride && (
          <div className="md:col-span-3">
            <Label htmlFor="level-select">Səviyyə</Label>
            <Select
              id="level-select"
              value={filters.level}
              onChange={handleLevelChange}
            >
              <option value="">Bütün səviyyələr</option>
              <option value="JUNIOR">Junior</option>
              <option value="SENIOR">Senior</option>
              <option value="BOTH">Hər iki səviyyə</option>
            </Select>
          </div>
        )}
        <div className="md:col-span-3 relative">
          <Label htmlFor="search-input">Axtarış</Label>
          <div className="flex items-center">
            <Input
              id="search-input"
              placeholder="Məsələ mövzusuna görə axtarın..."
              value={filters.search}
              onChange={handleSearchChange}
              className="pl-9"
            />
            <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none text-muted-foreground">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z" />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Count */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {pastPapers.length} məsələ
        {hasAnyFilter && <span>· filtrləndi</span>}
      </div>

      {/* Past papers grid */}
      {pastPapers.length === 0 ? (
        <EmptyState
          title="Heç bir məsələ tapılmadı"
          description="Seçilmiş kriterlərə uyğun keçmiş olimpiada məsələsi yoxdur."
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pastPapers.map((paper) => (
            <Card key={paper.id} className="p-5 flex flex-col">
              <CardHeader className="pb-3">
                <Badge variant="outline" className="mb-2">
                  Keçmiş Məsələ
                </Badge>
                <CardTitle className="text-base">{paper.title}</CardTitle>
                {paper.description && (
                  <CardDescription className="text-xs line-clamp-2 mb-3">
                    {paper.description}
                  </CardDescription>
                )}
                <div className="flex flex-wrap gap-2 text-xs">
                  {paper.year && (
                    <span className="rounded-full border px-2.5 py-0.5 font-semibold border-input text-muted-foreground">
                      {paper.year}
                    </span>
                  )}
                  {paper.stage && (
                    <span className="rounded-full border px-2.5 py-0.5 font-semibold border-input text-muted-foreground">
                      {paper.stage}
                    </span>
                  )}
                  {paper.level && (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-semibold ${levelBadge(paper.level)}`}
                    >
                      {levelLabel(paper.level)}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="flex-1">
                <div className="mt-auto grid grid-cols-2 gap-2">
                  <a
                    href={`/api/resources/${paper.id}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="Button"
                  >
                    <Button variant="outline" size="sm" className="w-full">
                      PDF-ni oxu
                    </Button>
                  </a>
                  <a
                    href={`/api/resources/${paper.id}/download`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="Button"
                  >
                    <Button variant="default" size="sm" className="w-full">
                      Yüklə
                    </Button>
                  </a>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
