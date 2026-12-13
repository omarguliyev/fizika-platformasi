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
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Select, Label, Input } from "@/components/ui/input"
import { Loading, EmptyState } from "@/components/ui/loading"
import { PastPapersLogo } from "@/components/resources/past-papers-logo"
import {
  formatPastPaperYear,
  getPastPaperYears,
  PAST_PAPER_MIXED_YEAR,
  PAST_PAPER_STAGES,
  PAST_PAPER_TYPES,
} from "@/lib/past-papers"

type PastPaper = {
  id: string
  title: string
  description: string | null
  year: number | null
  isMixedYear: boolean
  stage: string | null
  competitionType: string | null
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
  const [pastPapers, setPastPapers] = useState<PastPaper[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const defaultFilters = {
    year: "",
    stage: "",
    competitionType: "",
    level: levelOverride ?? "",
    search: "",
  }
  const [draftFilters, setDraftFilters] = useState(defaultFilters)
  const [appliedFilters, setAppliedFilters] = useState(defaultFilters)

  // Fetch past papers based on the selected filters
  const fetchPapers = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams()
      params.append("resourceType", "PAST_PAPER")

      if (appliedFilters.year) params.append("year", appliedFilters.year)
      if (appliedFilters.stage) params.append("stage", appliedFilters.stage)
      if (appliedFilters.competitionType) params.append("competitionType", appliedFilters.competitionType)
      if (appliedFilters.level) params.append("level", appliedFilters.level)
      if (appliedFilters.search) params.append("search", appliedFilters.search)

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
  }, [appliedFilters])

  useEffect(() => {
    void Promise.resolve().then(fetchPapers)
  }, [fetchPapers])

  const handleYearChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDraftFilters((prev) => ({ ...prev, year: e.target.value }))
  }

  const handleStageChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDraftFilters((prev) => ({ ...prev, stage: e.target.value }))
  }

  const handleCompetitionTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDraftFilters((prev) => ({ ...prev, competitionType: e.target.value }))
  }

  const handleLevelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setDraftFilters((prev) => ({ ...prev, level: e.target.value }))
  }

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDraftFilters((prev) => ({ ...prev, search: e.target.value }))
  }

  const applyFilters = () => {
    setAppliedFilters(draftFilters)
  }

  const handleFilterReset = () => {
    const defaults = {
      year: "",
      stage: "",
      competitionType: "",
      level: levelOverride ?? "",
      search: "",
    }
    setDraftFilters(defaults)
    setAppliedFilters(defaults)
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

  const hasAnyFilter = Boolean(
    appliedFilters.year ||
      appliedFilters.stage ||
      appliedFilters.competitionType ||
      (!levelOverride && appliedFilters.level) ||
      appliedFilters.search
  )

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
              Müxtəlif fizika olimpiadalarının keçmiş illər üzrə məsələləri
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
      <div
        className={`grid items-start gap-4 sm:grid-cols-2 ${
          levelOverride ? "lg:grid-cols-4" : "lg:grid-cols-5"
        }`}
      >
        <div>
          <Label htmlFor="year-select">İl</Label>
          <Select
            id="year-select"
            value={draftFilters.year}
            onChange={handleYearChange}
          >
            <option value="">Bütün illər</option>
            <option value={PAST_PAPER_MIXED_YEAR}>Qarışıq</option>
            {getPastPaperYears().map((year) => (
              <option key={year} value={year}>
                {formatPastPaperYear(year)}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="stage-select">Mərhələ</Label>
          <Select
            id="stage-select"
            value={draftFilters.stage}
            onChange={handleStageChange}
          >
            <option value="">Bütün mərhələlər</option>
            {PAST_PAPER_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {stage}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="competition-type-select">Yarış növü</Label>
          <Select
            id="competition-type-select"
            value={draftFilters.competitionType}
            onChange={handleCompetitionTypeChange}
          >
            <option value="">Bütün növlər</option>
            {PAST_PAPER_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </Select>
        </div>
        {!levelOverride && (
          <div>
            <Label htmlFor="level-select">Səviyyə</Label>
            <Select
              id="level-select"
              value={draftFilters.level}
              onChange={handleLevelChange}
            >
              <option value="">Bütün səviyyələr</option>
              <option value="JUNIOR">Junior</option>
              <option value="SENIOR">Senior</option>
              <option value="BOTH">Hər iki səviyyə</option>
            </Select>
          </div>
        )}
        <div className="relative">
          <Label htmlFor="search-input">Axtarış</Label>
          <div className="flex items-center">
            <Input
              id="search-input"
              placeholder="Məsələ mövzusuna görə axtarın..."
              value={draftFilters.search}
              onChange={handleSearchChange}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  applyFilters()
                }
              }}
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
      <div className="flex flex-wrap justify-end gap-2 mt-4">
        <Button type="button" onClick={applyFilters}>Filterlə</Button>
        <Button type="button" variant="outline" onClick={handleFilterReset}>
          Sıfırla
        </Button>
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
                  {(paper.year || paper.isMixedYear) && (
                    <span className="rounded-full border px-2.5 py-0.5 font-semibold border-input text-muted-foreground">
                      {formatPastPaperYear(paper.year, paper.isMixedYear)}
                    </span>
                  )}
                  {paper.stage && (
                    <span className="rounded-full border px-2.5 py-0.5 font-semibold border-input text-muted-foreground">
                      {paper.stage}
                    </span>
                  )}
                  {paper.competitionType && (
                    <span className="rounded-full border px-2.5 py-0.5 font-semibold border-input text-muted-foreground">
                      {PAST_PAPER_TYPES.find((type) => type.value === paper.competitionType)?.label
                        || paper.competitionType}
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
                    href={`/api/resources/${paper.id}/download?download=1`}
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
