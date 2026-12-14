"use client"

import { useEffect, useState } from "react"

import { cn } from "@/lib/cn"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ProblemsetLogo } from "@/components/problems/problemset-logo"
import { MathExpressionField } from "@/components/MathExpressionField"
import { MathExpressionListField } from "@/components/MathExpressionListField"

type Problem = {
  id: string
  title: string
  statement: string
  topic: string
  subtopic: string | null
  difficulty: "easy" | "medium" | "hard"
  questionType: string
  acceptedAnswers?: string
  tolerance?: number | null
  mathGradingMode?: string | null
  imageUrl: string | null
  pdfUrl: string | null
  source: string | null
  level: string | null
  sourceType: string | null
  sourceContestId: string | null
  sourcePastPaperId: string | null
  sourceYear: number | null
  sourceProblemNumber: string | null
  isPublished: boolean
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

type DifficultyOption = "easy" | "medium" | "hard"
type QuestionTypeOption = "multiple_choice" | "written" | "numerical" | "mathematical"
type LevelOption = "JUNIOR" | "SENIOR" | "BOTH"
type SourceTypeOption = "original" | "contest" | "past_paper"
type SourceFilterOption = "all" | "original" | "contest" | "past_paper"

function localDateTime(value: string | null) {
  if (!value) return ""
  const date = new Date(value)
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16)
}

function publishBadge(isPublished: boolean) {
  return isPublished ? (
    <Badge variant="secondary" className="text-xs">
      Dərc olunub
    </Badge>
  ) : (
    <Badge variant="outline" className="text-xs">
      Taslak
    </Badge>
  )
}

function sourceTypeBadge(sourceType: string | null) {
  if (!sourceType) return <Badge variant="outline" className="text-xs">—</Badge>
  const labels: Record<string, string> = {
    original: "Orijinal",
    contest: "Kontestdən",
    past_paper: "Keçmiş imtahan",
  }
  return (
    <Badge variant="outline" className="text-xs">
      {labels[sourceType] ?? sourceType}
    </Badge>
  )
}

export default function AdminProblemset() {
  const [problems, setProblems] = useState<Problem[]>([])
  const [selectedId, setSelectedId] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [problemForm, setProblemForm] = useState({
    title: "",
    statement: "",
    topic: "",
    subtopic: "",
    difficulty: "medium" as DifficultyOption,
    question_type: "written" as QuestionTypeOption,
    accepted_answers: "",
    tolerance: "",
    math_grading_mode: "symbolic",
    image_url: "",
    pdf_url: "",
    source: "",
    level: "BOTH" as LevelOption,
    source_type: "original" as SourceTypeOption,
    source_contest_id: "",
    source_past_paper_id: "",
    source_year: "",
    source_problem_number: "",
    is_published: true,
  })
  const [sourceFilter, setSourceFilter] = useState<SourceFilterOption>("all")

  useEffect(() => {
    let active = true
    fetch("/api/problems")
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || "Problem cəməsini yükləmək olmadı.")
        if (active) {
          setProblems(Array.isArray(data.data) ? data.data : [])
          if (data.data.length) setSelectedId((current) => current || data.data[0].id)
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Problem cəməsini yükləmək olmadı.")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function refreshProblems(selectId?: string) {
    const response = await fetch("/api/problems")
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || "Problem cəməsini yükləmək olmadı.")
    setProblems(data.data)
    if (selectId) setSelectedId(selectId)
  }

  async function createProblem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch("/api/problems", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...problemForm,
          tolerance: problemForm.tolerance ? Number(problemForm.tolerance) : null,
          source_year: problemForm.source_year ? Number(problemForm.source_year) : null,
          is_published: problemForm.is_published,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Problemi yarada bilmədik.")
      await refreshProblems(data.id)
      setProblemForm({
        title: "",
        statement: "",
        topic: "",
        subtopic: "",
        difficulty: "medium",
        question_type: "written",
        accepted_answers: "",
        tolerance: "",
        math_grading_mode: "symbolic",
        image_url: "",
        pdf_url: "",
        source: "",
        level: "BOTH",
        source_type: "original",
        source_contest_id: "",
        source_past_paper_id: "",
        source_year: "",
        source_problem_number: "",
        is_published: true,
      })
      setNotice("Problem yaradıldı.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Problemi yarada bilmədik.")
    } finally {
      setSaving(false)
    }
  }

  async function saveProblem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId) return
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch(`/api/problems/${selectedId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...problemForm,
          tolerance: problemForm.tolerance ? Number(problemForm.tolerance) : null,
          source_year: problemForm.source_year ? Number(problemForm.source_year) : null,
          is_published: problemForm.is_published,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Problemi yeniləyə bilmədik.")
      await refreshProblems(selectedId)
      setNotice(data.isPublished ? "Problem dərc edildi." : "Problem gizlənmişdir.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Problemi yeniləyə bilmədik.")
    } finally {
      setSaving(false)
    }
  }

  async function deleteProblem() {
    const selected = problems.find((p) => p.id === selectedId)
    if (!selected) return
    setError("")

    // If the question is tied to a contest (source_contest_id set), unpublish instead of delete
    // to preserve the contest relationship. Otherwise offer full delete.
    const isContestSourced = Boolean(selected.sourceContestId)

    if (isContestSourced) {
      const confirmed = window.confirm(
        `“${selected.title}” problemi kontest #{selected.sourceContestId.slice(0, 8)} tərəfindən source edilmişdir. Problem cəməsindən gizləmək (unpublish) etmək istəyirsinizsə "Tamam" basın — kontest əlaqəsi qorunacaq. Silmək (delete) istəmirsə "İmtina" seçin.`,
      )
      if (!confirmed) return
      try {
        const response = await fetch(`/api/problems/${selectedId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...problemForm,
            tolerance: problemForm.tolerance ? Number(problemForm.tolerance) : null,
            source_year: problemForm.source_year ? Number(problemForm.source_year) : null,
            is_published: false,
          }),
        })
        if (!response.ok) throw new Error(response?.statusText || "Problemi gizləməə bilmədik.")
        await refreshProblems(selectedId)
        setNotice("Problem problem cəməsindən gizləndi (kontest əlaqəsi qorunub).")
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Problemi gizləməə bilmədik.")
      }
      return
    }

    if (
      !window.confirm(`“${selected.title}” problemini tamamilə silmək istədiyinizə əminsinizmi?`)
    )
      return
    try {
      const response = await fetch(`/api/problems/${selectedId}`, { method: "DELETE" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Problemi silə bilmədik.")
      const remaining = problems.filter((p) => p.id !== selectedId)
      setProblems(remaining)
      setSelectedId(remaining[0]?.id ?? "")
      setNotice("Problem silindi.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Problemi silə bilmədik.")
    }
  }

  function loadProblemIntoForm(problem: Problem) {
    setProblemForm({
      title: problem.title,
      statement: problem.statement,
      topic: problem.topic,
      subtopic: problem.subtopic ?? "",
      difficulty: problem.difficulty,
      question_type: problem.questionType as QuestionTypeOption,
      accepted_answers: problem.acceptedAnswers ?? "",
      tolerance: problem.tolerance == null ? "" : String(problem.tolerance),
      math_grading_mode: problem.mathGradingMode ?? "symbolic",
      image_url: problem.imageUrl ?? "",
      pdf_url: problem.pdfUrl ?? "",
      source: problem.source ?? "",
      level: (problem.level ?? "BOTH") as LevelOption,
      source_type: (problem.sourceType ?? "original") as SourceTypeOption,
      source_contest_id: problem.sourceContestId ?? "",
      source_past_paper_id: problem.sourcePastPaperId ?? "",
      source_year: problem.sourceYear ? String(problem.sourceYear) : "",
      source_problem_number: problem.sourceProblemNumber ?? "",
      is_published: problem.isPublished,
    })
  }

  const filteredProblems = problems.filter((p) => {
    if (sourceFilter === "all") return true
    return p.sourceType === sourceFilter
  })

  const selectedProblem = problems.find((p) => p.id === selectedId)
  const mathAnswerLines = problemForm.accepted_answers.split(/\r?\n/)

  function updatePrimaryMathAnswer(value: string) {
    setProblemForm((current) => {
      const [, ...alternatives] = current.accepted_answers.split(/\r?\n/)
      return { ...current, accepted_answers: [value, ...alternatives].join("\n") }
    })
  }

  function updateMathAlternatives(value: string) {
    setProblemForm((current) => {
      const [primary = ""] = current.accepted_answers.split(/\r?\n/)
      return { ...current, accepted_answers: [primary, value].join("\n") }
    })
  }

  function renderMathAnswerFields(idPrefix: string) {
    if (problemForm.question_type !== "mathematical") return null
    return (
      <div className="space-y-3 rounded-md border border-border p-3">
        <Label htmlFor={`${idPrefix}-math-answer`} className="text-sm font-medium text-foreground">
          Düzgün riyazi ifadə
        </Label>
        <MathExpressionField
          id={`${idPrefix}-math-answer`}
          label="Düzgün riyazi ifadə"
          value={mathAnswerLines[0] ?? ""}
          onChange={updatePrimaryMathAnswer}
          disabled={saving}
        />
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-math-alternatives`} className="text-sm font-medium text-foreground">
            Digər qəbul edilən ifadələr
          </Label>
          <MathExpressionListField
            id={`${idPrefix}-math-alternatives`}
            label="Digər qəbul edilən ifadə"
            value={mathAnswerLines.slice(1).join("\n")}
            onChange={updateMathAlternatives}
            disabled={saving}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-math-mode`} className="text-sm font-medium text-foreground">
            Yoxlama üsulu
          </Label>
          <Select
            id={`${idPrefix}-math-mode`}
            value={problemForm.math_grading_mode}
            onChange={(event) => setProblemForm({ ...problemForm, math_grading_mode: event.target.value })}
            className="w-full"
          >
            <option value="symbolic">Riyazi ekvivalentlik</option>
            <option value="numeric">Rəqəmsal dəqiqlik</option>
          </Select>
        </div>
        {problemForm.math_grading_mode === "numeric" && (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-math-tolerance`} className="text-sm font-medium text-foreground">
              Rəqəmsal tolerans (±)
            </Label>
            <Input
              id={`${idPrefix}-math-tolerance`}
              type="number"
              min="0"
              step="any"
              value={problemForm.tolerance}
              onChange={(event) => setProblemForm({ ...problemForm, tolerance: event.target.value })}
              placeholder="0.01"
              className="w-full"
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <section className="space-y-6">
      <header className="flex items-center gap-4">
        <ProblemsetLogo className="h-14 w-14" />
        <div>
          <h2 className="text-xl font-bold text-foreground">Məsələ toplusu (Admin)</h2>
          <p className="mt-1 text-muted-foreground">
            Problem cəməsində görünən bütün məsələləri idarə edin — daxil ola bilən
            stationary məqalələr, kontestdən source edən və keçmiş imtahandan alınmış
            məsələlər. Kontestdə istifadə olunan məsələ silinərkən əlaqə qorunur.
          </p>
        </div>
      </header>
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-success/20 bg-surface-success p-3 text-sm text-success">
          {notice}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.6fr)]">
        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Problemlər</CardTitle>
            </CardHeader>
            <CardContent className="p-0 pt-4">
              <div className="mt-3 space-y-2">
                {loading ? (
                  <p className="text-sm text-muted-foreground">Yüklənir...</p>
                ) : (
                  <>
                    <div className="space-y-2 mb-3">
                      <Label className="text-xs font-medium text-muted-foreground uppercase">
                        Mənbə tipi
                      </Label>
                      <Select
                        value={sourceFilter}
                        onChange={(event) =>
                          setSourceFilter(event.target.value as SourceFilterOption)
                        }
                        className="w-full text-sm"
                      >
                        <option value="all">Bütün mənbələr</option>
                        <option value="original">Orijinal</option>
                        <option value="contest">Kontestdən</option>
                        <option value="past_paper">Keçmiş imtahandan</option>
                      </Select>
                    </div>
                    {filteredProblems.map((problem) => (
                      <button
                        key={problem.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(problem.id)
                          setError("")
                          setNotice("")
                          loadProblemIntoForm(problem)
                        }}
                        className={cn(
                          "w-full rounded-lg border p-3 text-left transition text-sm",
                          selectedId === problem.id
                            ? "border-accent bg-accent/50 text-accent-foreground"
                            : "border-input text-muted-foreground hover:bg-accent/50"
                        )}
                      >
                        <div className="flex flex-col gap-1">
                          <span className="block font-medium text-foreground">
                            {problem.title}
                          </span>
                          <span className="flex justify-between text-xs text-muted-foreground">
                            <span>{publishBadge(problem.isPublished)}</span>
                            <span>{sourceTypeBadge(problem.sourceType)}</span>
                            <span>{problem.level}</span>
                          </span>
                        </div>
                      </button>
                    ))}
                    {filteredProblems.length === 0 && (
                      <p className="text-sm text-muted-foreground">Hələ problem yoxdur.</p>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          <form
            onSubmit={createProblem}
            className="space-y-3 rounded-xl border border-input bg-background p-5 shadow-md"
          >
            <h3 className="font-semibold text-foreground">Yeni problem</h3>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Problem adı</Label>
              <Input
                required
                maxLength={120}
                value={problemForm.title}
                onChange={(event) => setProblemForm({ ...problemForm, title: event.target.value })}
                className="w-full"
                placeholder="Məsələn, A. Hərəkət"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Problem mətnı</Label>
              <textarea
                required
                maxLength={20000}
                value={problemForm.statement}
                onChange={(event) => setProblemForm({ ...problemForm, statement: event.target.value })}
                rows={5}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                placeholder="Problemin tam şərtini daxil edin..."
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Mövzu</Label>
              <Input
                required
                maxLength={120}
                value={problemForm.topic}
                onChange={(event) => setProblemForm({ ...problemForm, topic: event.target.value })}
                className="w-full"
                placeholder="Məsələn, Mexanika"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Alt mövzu (istəyə bağlı)</Label>
              <Input
                maxLength={120}
                value={problemForm.subtopic}
                onChange={(event) => setProblemForm({ ...problemForm, subtopic: event.target.value })}
                className="w-full"
                placeholder="Məsələn, Künən təsiri"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-sm font-medium text-muted-foreground">Qiylabilirlik</Label>
                <Select
                  value={problemForm.difficulty}
                  onChange={(event) =>
                    setProblemForm({ ...problemForm, difficulty: event.target.value as DifficultyOption })
                  }
                  className="w-full"
                >
                  <option value="easy">Asan</option>
                  <option value="medium">Orta</option>
                  <option value="hard">Çətin</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-muted-foreground">Kateqoriya</Label>
                <Select
                  value={problemForm.level}
                  onChange={(event) =>
                    setProblemForm({ ...problemForm, level: event.target.value as LevelOption })
                  }
                  className="w-full"
                >
                  <option value="JUNIOR">Junior</option>
                  <option value="SENIOR">Senior</option>
                  <option value="BOTH">Hər iki bölmə</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-muted-foreground">Sual tipi</Label>
                <Select
                  value={problemForm.question_type}
                  onChange={(event) =>
                    setProblemForm({ ...problemForm, question_type: event.target.value as QuestionTypeOption })
                  }
                  className="w-full"
                >
                  <option value="multiple_choice">Seçimli cavab</option>
                  <option value="written">Yazılı cavab</option>
                  <option value="numerical">Rəqəmsal cavab</option>
                  <option value="mathematical">Riyazi ifadə</option>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-muted-foreground">Mənbə tipi</Label>
                <Select
                  value={problemForm.source_type}
                  onChange={(event) =>
                    setProblemForm({ ...problemForm, source_type: event.target.value as SourceTypeOption })
                  }
                  className="w-full"
                >
                  <option value="original">Orijinal</option>
                  <option value="contest">Kontestdən</option>
                  <option value="past_paper">Keçmiş imtahandan</option>
                </Select>
              </div>
            </div>
            {renderMathAnswerFields("new-problem")}
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Görünürlük</Label>
              <Select
                value={String(problemForm.is_published)}
                onChange={(event) =>
                  setProblemForm({ ...problemForm, is_published: event.target.value === "true" })
                }
                className="w-full"
              >
                <option value="true">Dərc olunub — görünən</option>
                <option value="false">Taslak — gizli</option>
              </Select>
            </div>
            <Button type="submit" disabled={saving} className="w-full">
              {saving ? "Yaradılır..." : "Problemi yarat"}
            </Button>
          </form>
        </aside>

        {selectedProblem ? (
          <div className="space-y-6">
            <form onSubmit={saveProblem} className="space-y-4 rounded-xl border border-input bg-background p-5 shadow-md">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-lg font-bold text-foreground">Problem məlumatları</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Gizlənmiş məsələ Məsələ toplusunda görünməyəcək, amma kontestdə
                    istifadə olunarsa əlaqə qorunur.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={deleteProblem}
                  className="rounded-md border border-destructive/50 px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                >
                  Problemi sil / gizlə
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Ad</Label>
                  <Input
                    required
                    maxLength={120}
                    value={problemForm.title}
                    onChange={(event) => setProblemForm({ ...problemForm, title: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Problem mətnı</Label>
                  <textarea
                    required
                    maxLength={20000}
                    value={problemForm.statement}
                    onChange={(event) => setProblemForm({ ...problemForm, statement: event.target.value })}
                    rows={7}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    placeholder="Problemin tam şərtini daxil edin..."
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Mövzu</Label>
                  <Input
                    required
                    maxLength={120}
                    value={problemForm.topic}
                    onChange={(event) => setProblemForm({ ...problemForm, topic: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Alt mövzu (istəyə bağlı)</Label>
                  <Input
                    maxLength={120}
                    value={problemForm.subtopic}
                    onChange={(event) => setProblemForm({ ...problemForm, subtopic: event.target.value })}
                    className="w-full"
                    placeholder="Məsələn, Künən təsiri"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Şəkil URL (istəyə bağlı)</Label>
                  <Input
                    value={problemForm.image_url}
                    onChange={(event) => setProblemForm({ ...problemForm, image_url: event.target.value })}
                    className="w-full"
                    placeholder="/api/community-images/..."
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">PDF URL (istəyə bağlı)</Label>
                  <Input
                    value={problemForm.pdf_url}
                    onChange={(event) => setProblemForm({ ...problemForm, pdf_url: event.target.value })}
                    className="w-full"
                    placeholder="/api/resources/.../download"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Mənbə (istəyə bağlı)</Label>
                  <Input
                    value={problemForm.source}
                    onChange={(event) => setProblemForm({ ...problemForm, source: event.target.value })}
                    className="w-full"
                    placeholder="Məsələn, Fizika Olimpiadası 2024"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Mənbə ili (istəyə bağlı)</Label>
                  <Input
                    type="number"
                    min="1900"
                    max="2100"
                    value={problemForm.source_year}
                    onChange={(event) => setProblemForm({ ...problemForm, source_year: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Mənbə nömrəsi (istəyə bağlı)</Label>
                  <Input
                    value={problemForm.source_problem_number}
                    onChange={(event) => setProblemForm({ ...problemForm, source_problem_number: event.target.value })}
                    className="w-full"
                    placeholder="Məsələn, 3"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Qiylabilirlik</Label>
                  <Select
                    value={problemForm.difficulty}
                    onChange={(event) =>
                      setProblemForm({ ...problemForm, difficulty: event.target.value as DifficultyOption })
                    }
                    className="w-full"
                  >
                    <option value="easy">Asan</option>
                    <option value="medium">Orta</option>
                    <option value="hard">Çətin</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Kateqoriya</Label>
                  <Select
                    value={problemForm.level}
                    onChange={(event) =>
                      setProblemForm({ ...problemForm, level: event.target.value as LevelOption })
                    }
                    className="w-full"
                  >
                    <option value="JUNIOR">Junior</option>
                    <option value="SENIOR">Senior</option>
                    <option value="BOTH">Hər iki bölmə</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Sual tipi</Label>
                  <Select
                    value={problemForm.question_type}
                    onChange={(event) =>
                      setProblemForm({ ...problemForm, question_type: event.target.value as QuestionTypeOption })
                    }
                    className="w-full"
                  >
                    <option value="multiple_choice">Seçimli cavab</option>
                    <option value="written">Yazılı cavab</option>
                    <option value="numerical">Rəqəmsal cavab</option>
                    <option value="mathematical">Riyazi ifadə</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Mənbə tipi</Label>
                  <Select
                    value={problemForm.source_type}
                    onChange={(event) =>
                      setProblemForm({ ...problemForm, source_type: event.target.value as SourceTypeOption })
                    }
                    className="w-full"
                  >
                    <option value="original">Orijinal</option>
                    <option value="contest">Kontestdən</option>
                    <option value="past_paper">Keçmiş imtahandan</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Görünürlük</Label>
                  <Select
                    value={String(problemForm.is_published)}
                    onChange={(event) =>
                      setProblemForm({ ...problemForm, is_published: event.target.value === "true" })
                    }
                    className="w-full"
                  >
                    <option value="true">Dərc olunub — görünən</option>
                    <option value="false">Taslak — gizli</option>
                  </Select>
                </div>
                {selectedProblem.sourceContestId && (
                  <div className="sm:col-span-2 space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">Kontest mənbəyi</Label>
                    <div className="rounded-md border border-input bg-surface-muted p-3 text-sm text-muted-foreground">
                      Bu problem kontest #{selectedProblem.sourceContestId.slice(0, 8)} tərəfindən
                      source edilib.
                    </div>
                  </div>
                )}
              </div>
              {renderMathAnswerFields("edit-problem")}
              <Button type="submit" disabled={saving} className="w-full">
                {saving ? "Saxlanılır..." : "Məlumatları saxla"}
              </Button>
            </form>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-input bg-background p-10 text-center">
            <p className="text-muted-foreground">
              Əvvəlcə soldakı siyahıdan problem seçin və ya yeni problem yaradın.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
