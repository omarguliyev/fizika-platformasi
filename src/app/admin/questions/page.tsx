"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { KaTeX } from "react-katex"
import "katex/dist/katex.min.css"

import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { MathExpressionField } from "@/components/MathExpressionField"
import { MathChoiceField } from "@/components/MathChoiceField"
import { MathExpressionListField } from "@/components/MathExpressionListField"
import { MathText } from "@/components/MathText"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"

const DIFFICULTY_LABEL: Record<string, string> = {
  easy: "Asan",
  medium: "Orta",
  hard: "Çətin",
}
const DIFFICULTY_BADGE: Record<string, string> = {
  easy: "bg-surface-success border-success/20 text-success",
  medium: "bg-surface-warning border-warning/20 text-warning",
  hard: "bg-surface-destructive border-destructive/20 text-destructive",
}
const LEVEL_LABEL: Record<string, string> = {
  JUNIOR: "Junior",
  SENIOR: "Senior",
  BOTH: "Hər iki səviyyə",
}
const SOURCE_TYPE_LABEL: Record<string, string> = {
  original: "Orijinal məsələ",
  contest: "Kontestdən",
  past_paper: "Keçmiş imtahandan",
}
const QUESTION_TYPE_LABEL: Record<string, string> = {
  OPEN_ANSWER: "Açıq cavab (yazılı)",
  MULTIPLE_CHOICE: "Tək seçimli",
  MULTIPLE_SELECT: "Çoxlu seçimli",
  MATH_EXPRESSION: "Riyazi ifadə",
}

type ChoiceItem = {
  id: string
  text: string
  isCorrect: boolean
}

type ImageItem = {
  id: string
  url: string
  path: string
  preview: string
  order: number
}

type QuestionRow = {
  id: string
  title: string
  statement: string
  topic: string | null
  subtopic: string | null
  difficulty: string | null
  questionType: string | null
  imageUrl: string | null
  pdfUrl: string | null
  source: string | null
  level: string | null
  sourceType: string | null
  sourceYear: number | null
  sourceProblemNumber: number | null
  isPublished: boolean
  createdAt: string
  choices?: unknown[]
  solution?: unknown | null
}

type FormData = {
  title: string
  statement: string
  topic: string
  subtopic: string
  difficulty: string
  questionType: string
  imageUrl: string
  pdfUrl: string
  source: string
  level: string
  sourceType: string
  sourceYear: string
  sourceProblemNumber: string
  isPublished: boolean
  choices: ChoiceItem[]
  acceptedAnswers: string
  mathGradingMode: string
  tolerance: string
  solution: string
  correctChoiceId: string
}

const newChoice = (): ChoiceItem => ({
  id: crypto.randomUUID(),
  text: "",
  isCorrect: false,
})

const emptyForm = (): FormData => ({
  title: "",
  statement: "",
  topic: "",
  subtopic: "",
  difficulty: "easy",
  questionType: "OPEN_ANSWER",
  imageUrl: "",
  pdfUrl: "",
  source: "",
  level: "JUNIOR",
  sourceType: "original",
  sourceYear: "",
  sourceProblemNumber: "",
  isPublished: true,
  choices: [],
  acceptedAnswers: "",
  mathGradingMode: "symbolic",
  tolerance: "",
  solution: "",
  correctChoiceId: "",
})

// Split statement text into segments of { type: "text" | "math", content: string }
// Supports $$...$$ (display) and $...$ (inline) delimiters.
function parseMathSegments(text: string) {
  const segments: { type: "text" | "math"; content: string; display?: boolean }[] = []
  let rest = text
  const displayRegex = /\$\$([\s\S]*?)\$\$/
  const inlineRegex = /\$([^\$]+?)\$/

  while (rest.length > 0) {
    const displayMatch = rest.match(displayRegex)
    const inlineMatch = rest.match(inlineRegex)

    let match: RegExpMatchArray | null = null
    let isDisplay = false
    let delimiterLen = 0

    if (displayMatch && inlineMatch) {
      if (displayMatch.index! <= inlineMatch.index!) {
        match = displayMatch
        isDisplay = true
        delimiterLen = 2
      } else {
        match = inlineMatch
        isDisplay = false
        delimiterLen = 1
      }
    } else if (displayMatch) {
      match = displayMatch
      isDisplay = true
      delimiterLen = 2
    } else if (inlineMatch) {
      match = inlineMatch
      isDisplay = false
      delimiterLen = 1
    }

    if (!match) {
      segments.push({ type: "text", content: rest })
      break
    }

    if (match.index! > 0) {
      segments.push({ type: "text", content: rest.slice(0, match.index) })
    }

    segments.push({
      type: "math",
      content: match[1],
      display: isDisplay,
    })

    rest = rest.slice(match.index! + match[0].length)
  }

  return segments
}

export default function AdminQuestions() {
  const [questions, setQuestions] = useState<QuestionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState({
    difficulty: "",
    level: "",
    sourceType: "",
    topic: "",
    search: "",
  })
  const [modalOpen, setModalOpen] = useState(false)
  const [modalType, setModalType] = useState<"add" | "edit">("add")
  const [formData, setFormData] = useState<FormData>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [images, setImages] = useState<ImageItem[]>([])
  const [uploadingImage, setUploadingImage] = useState(false)
  const [previewMode, setPreviewMode] = useState(false)

  const fetchQuestions = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const queryParams = new URLSearchParams()
      if (filters.difficulty) queryParams.append("difficulty", filters.difficulty)
      if (filters.level) queryParams.append("level", filters.level)
      if (filters.sourceType) queryParams.append("source_type", filters.sourceType)
      if (filters.topic) queryParams.append("topic", filters.topic)
      if (filters.search) queryParams.append("search", filters.search)
      queryParams.append("limit", "100")

      const response = await fetch(`/api/questions?${queryParams.toString()}`)
      if (!response.ok) throw new Error("Sualları yükləmək olmadı.")
      const data = await response.json()
      setQuestions(Array.isArray(data.data) ? data.data : [])
    } catch (err) {
      setError("Sualları yükləmək olmadı.")
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [
    filters.difficulty,
    filters.level,
    filters.sourceType,
    filters.topic,
    filters.search,
  ])

  const handleAddQuestion = () => {
    setModalType("add")
    setFormData(emptyForm())
    setImages([])
    setEditingId(null)
    setPreviewMode(false)
    setModalOpen(true)
  }

  const handleEditQuestion = (question: QuestionRow) => {
    const choices =
      Array.isArray(question.choices) &&
      question.choices.length > 0
        ? (question.choices as unknown[]).map((c: unknown) => ({
            id: (c as { id?: string }).id || crypto.randomUUID(),
            text: (c as { text?: string }).text || "",
            isCorrect: Boolean((c as { is_correct?: boolean }).is_correct),
          }))
        : []
    const solution = question.solution as {
      accepted_answers?: string | null
      math_grading_mode?: string | null
      tolerance?: number | null
      solution?: string | null
      correct_choice_id?: string | null
    } | null

    setModalType("edit")
    setFormData({
      title: question.title || "",
      statement: question.statement || "",
      topic: question.topic || "",
      subtopic: question.subtopic || "",
      difficulty: question.difficulty || "easy",
      questionType:
        question.questionType === "mathematical"
          ? "MATH_EXPRESSION"
          : question.questionType === "written"
          ? "OPEN_ANSWER"
          : question.questionType === "multiple_choice" &&
            (question.solution as { correct_choice_id?: string | null } | null)
              ?.correct_choice_id
            ? "MULTIPLE_CHOICE"
            : question.questionType === "multiple_choice"
              ? "MULTIPLE_SELECT"
              : "OPEN_ANSWER",
      imageUrl: question.imageUrl || "",
      pdfUrl: question.pdfUrl || "",
      source: question.source || "",
      level: question.level || "JUNIOR",
      sourceType: question.sourceType || "original",
      sourceYear: question.sourceYear ? String(question.sourceYear) : "",
      sourceProblemNumber: question.sourceProblemNumber
        ? String(question.sourceProblemNumber)
        : "",
      isPublished: question.isPublished,
      choices,
      acceptedAnswers: solution?.accepted_answers ?? "",
      mathGradingMode: solution?.math_grading_mode ?? "symbolic",
      tolerance: solution?.tolerance != null ? String(solution.tolerance) : "",
      solution: solution?.solution ?? "",
      correctChoiceId: solution?.correct_choice_id ?? "",
    })
    setImages(
      (question.imageUrl ? [{ id: crypto.randomUUID(), url: question.imageUrl, path: question.imageUrl, preview: question.imageUrl, order: 0 }] : []),
    )
    setEditingId(question.id)
    setPreviewMode(false)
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

  // ---- Choice management ----

  const handleChoiceChange = (index: number, value: string) => {
    setFormData((prev) => {
      const next = [...prev.choices]
      next[index] = { ...next[index], text: value }
      return { ...prev, choices: next }
    })
  }

  const handleChoiceToggleCorrect = (index: number) => {
    setFormData((prev) => {
      const next = [...prev.choices]
      if (prev.questionType === "MULTIPLE_CHOICE") {
        // Single choice: only one can be correct
        next.forEach((c, i) => (c.isCorrect = i === index))
      } else {
        next[index].isCorrect = !next[index].isCorrect
      }
      return { ...prev, choices: next }
    })
  }

  const handleAddChoice = () => {
    setFormData((prev) => ({
      ...prev,
      choices: [
        ...prev.choices,
        {
          ...newChoice(),
          isCorrect:
            prev.questionType === "MULTIPLE_SELECT" ||
            !prev.choices.some((choice) => choice.isCorrect),
        },
      ],
    }))
  }

  const handleRemoveChoice = (index: number) => {
    setFormData((prev) => {
      const next = [...prev.choices]
      next.splice(index, 1)
      return { ...prev, choices: next }
    })
  }

  const correctChoiceCount = useMemo(
    () => formData.choices.filter((c) => c.isCorrect).length,
    [formData.choices],
  )

  // ---- Image management ----

  const handleImageUpload = async (file: File) => {
    setUploadingImage(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      if (editingId) formData.append("questionId", editingId)

      const response = await fetch("/api/uploads/question-image", {
        method: "POST",
        body: formData,
      })
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.error || "Şəkil yüklənmə olmadı.")
      }
      const result = await response.json()

      const newItem: ImageItem = {
        id: crypto.randomUUID(),
        url: result.url,
        path: result.path,
        preview: result.url,
        order: images.length,
      }
      setImages((prev) => [...prev, newItem])
      setFormData((prev) => ({ ...prev, imageUrl: result.url }))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Şəkil yüklənmə olmadı.")
    } finally {
      setUploadingImage(false)
    }
  }

  const handleRemoveImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index))
    setFormData((prev) => ({
      ...prev,
      imageUrl: prev.choices.length > 0 ? prev.imageUrl : "",
    }))
  }

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      // Show preview immediately
      const preview = URL.createObjectURL(file)
      setImages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), url: "", path: "", preview, order: prev.length },
      ])
      handleImageUpload(file)
      e.target.value = ""
    }
  }

  // ---- Form submit ----

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSaving(true)

    if (!formData.title || !formData.statement) {
      setError("Başlıq və məsələ şərti tələb olunur.")
      setSaving(false)
      return
    }
    if (!formData.topic) {
      setError("Mövzu tələb olunur.")
      setSaving(false)
      return
    }
    if (!formData.difficulty) {
      setError("Qiylabilirlik səviyyəsi seçilməlidir.")
      setSaving(false)
      return
    }
    if (!formData.level) {
      setError("Kateqoriya (səviyyə) seçilməlidir.")
      setSaving(false)
      return
    }

    const isChoiceBased =
      formData.questionType === "MULTIPLE_CHOICE" ||
      formData.questionType === "MULTIPLE_SELECT"

    if (isChoiceBased && formData.choices.length === 0) {
      setError(
        "Seçimli sual üçün ən azı bir cavab variantsı tələb olunur.",
      )
      setSaving(false)
      return
    }

    const body = {
      title: formData.title,
      statement: formData.statement,
      topic: formData.topic,
      subtopic: formData.subtopic || null,
      difficulty: formData.difficulty,
      questionType: formData.questionType,
      imageUrl: formData.imageUrl || null,
      pdfUrl: formData.pdfUrl || null,
      source: formData.source || null,
      level: formData.level,
      sourceType: formData.sourceType || null,
      sourceYear: formData.sourceYear || null,
      sourceProblemNumber: formData.sourceProblemNumber || null,
      isPublished: formData.isPublished,
      choices: formData.choices.map((c, i) => ({
        text: c.text,
        order: i,
        isCorrect: c.isCorrect,
      })),
      acceptedAnswers: formData.acceptedAnswers || null,
      mathGradingMode: formData.mathGradingMode,
      tolerance: formData.tolerance ? Number(formData.tolerance) : null,
      solution: formData.solution || null,
      correctChoiceId: formData.correctChoiceId || null,
    }

    try {
      let response: Response
      if (modalType === "add") {
        response = await fetch("/api/questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      } else if (modalType === "edit" && editingId) {
        response = await fetch(`/api/questions?id=${encodeURIComponent(editingId)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        })
      } else {
        throw new Error("Sualı saxlamaq olmadı.")
      }

      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Sualı saxlamaq olmadı.")

      setModalOpen(false)
      setImages([])
      setPreviewMode(false)
      fetchQuestions()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sualı saxlamaq olmadı.")
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  const handleTogglePublish = async (question: QuestionRow) => {
    const newValue = !question.isPublished
    const solution = question.solution as {
      accepted_answers?: string | null
      math_grading_mode?: string | null
      tolerance?: number | null
      solution?: string | null
      correct_choice_id?: string | null
    } | null
    try {
      const response = await fetch(
        `/api/questions?id=${encodeURIComponent(question.id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: question.title,
            statement: question.statement,
            topic: question.topic || null,
            subtopic: question.subtopic || null,
            difficulty: question.difficulty,
            questionType:
              question.questionType === "mathematical"
                ? "MATH_EXPRESSION"
                : question.questionType === "written"
                ? "OPEN_ANSWER"
                : question.questionType,
            imageUrl: question.imageUrl || null,
            pdfUrl: question.pdfUrl || null,
            source: question.source || null,
            level: question.level,
            sourceType: question.sourceType || null,
            sourceYear: question.sourceYear || null,
            sourceProblemNumber: question.sourceProblemNumber || null,
            isPublished: newValue,
            acceptedAnswers: solution?.accepted_answers ?? null,
            mathGradingMode: solution?.math_grading_mode ?? null,
            tolerance: solution?.tolerance ?? null,
            solution: solution?.solution ?? null,
            correctChoiceId: solution?.correct_choice_id ?? null,
          }),
        },
      )
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Nəşriyyət statusunu dəyişmək olmadı.")
      setQuestions((current) =>
        current.map((q) => (q.id === question.id ? { ...q, isPublished: newValue } : q)),
      )
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Nəşriyyət statusunu dəyişmək olmadı.")
    }
  }

  const handleDeleteQuestion = async (id: string, title: string) => {
    if (
      !window.confirm(`“${title}” sualı silinsin? Bu əməli geri alınmayacaktır.`)
    )
      return
    try {
      const response = await fetch(`/api/questions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Sualı silmək olmadı.")
      setQuestions((current) => current.filter((q) => q.id !== id))
    } catch (err) {
      console.error(err)
      alert(err instanceof Error ? err.message : "Sualı silmək olmadı.")
    }
  }

  useEffect(() => {
    fetchQuestions()
  }, [fetchQuestions])

  const showChoiceFields = useMemo(
    () =>
      formData.questionType === "MULTIPLE_CHOICE" ||
      formData.questionType === "MULTIPLE_SELECT",
    [formData.questionType],
  )
  const showNumericFields = useMemo(
    () => formData.questionType === "OPEN_ANSWER" || formData.questionType === "MULTIPLE_CHOICE" || formData.questionType === "MULTIPLE_SELECT",
    [formData.questionType],
  )
  // accepted_answers/tolerance apply to written (open) and numerical; choices apply to multiple_choice/multiple_select.
  const showAcceptedAnswers = useMemo(
    () =>
      formData.questionType === "OPEN_ANSWER" ||
      formData.questionType === "MULTIPLE_CHOICE" ||
      formData.questionType === "MULTIPLE_SELECT",
    [formData.questionType],
  )
  const showTolerance = useMemo(
    () => formData.questionType === "OPEN_ANSWER" || formData.questionType === "MULTIPLE_CHOICE" || formData.questionType === "MULTIPLE_SELECT",
    [formData.questionType],
  )
  const mathAnswerLines = formData.acceptedAnswers.split(/\r?\n/)

  function updatePrimaryMathAnswer(value: string) {
    setFormData((current) => {
      const [, ...alternatives] = current.acceptedAnswers.split(/\r?\n/)
      return { ...current, acceptedAnswers: [value, ...alternatives].join("\n") }
    })
  }

  function updateMathAlternatives(value: string) {
    setFormData((current) => {
      const [primary = ""] = current.acceptedAnswers.split(/\r?\n/)
      return { ...current, acceptedAnswers: [primary, value].join("\n") }
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-bold text-foreground">Məsələ toplusu üzrə idarəetmə</h2>
          <p className="text-sm text-muted-foreground">
            /problems səhifəsində göstəriləcək sualları yaradın, redaktə edin və silin.
          </p>
        </div>
        <Button onClick={handleAddQuestion} className="w-auto">
          Yeni sual əlavə et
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
                placeholder="Sual axtarış..."
                value={filters.search}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, search: e.target.value }))
                }
                className="w-full pl-10"
              />
              <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
                <svg className="w-4 h-4 text-muted-foreground" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10.5 10.5a6 6 0 100-12 6 6 0 000 12z" />
                </svg>
              </div>
            </div>
            <div className="flex-1 md:w-auto space-x-4 grid grid-cols-1 md:grid-cols-4 gap-4">
              <Select
                name="difficulty"
                value={filters.difficulty}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, difficulty: e.target.value }))
                }
                className="w-full"
              >
                <option value="">Qiylabilirlik</option>
                <option value="easy">Asan</option>
                <option value="medium">Orta</option>
                <option value="hard">Çətin</option>
              </Select>
              <Select
                name="level"
                value={filters.level}
                onChange={(e) => setFilters((prev) => ({ ...prev, level: e.target.value }))}
                className="w-full"
              >
                <option value="">Səviyyə</option>
                <option value="JUNIOR">Junior</option>
                <option value="SENIOR">Senior</option>
                <option value="BOTH">Hər iki bölmə</option>
              </Select>
              <Select
                name="sourceType"
                value={filters.sourceType}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, sourceType: e.target.value }))
                }
                className="w-full"
              >
                <option value="">Mənbə növü</option>
                <option value="original">Orijinal</option>
                <option value="contest">Kontest</option>
                <option value="past_paper">Keçmiş imtahan</option>
              </Select>
              <Select
                name="topic"
                value={filters.topic}
                onChange={(e) => setFilters((prev) => ({ ...prev, topic: e.target.value }))}
                className="w-full"
              >
                <option value="">Mövzu</option>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Questions table */}
      <Card>
        <CardHeader>
          <CardTitle>Suallar Cədvəli</CardTitle>
          <CardDescription>
            /problems cəməsində görünəcək bütün suallar.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-input">
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Sual</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Mövzu</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Qiylabilirlik</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Səviyyə</th>
                  <th className="text-left px-6 py-4 text-sm font-medium text-muted-foreground">Mənbə</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Nşr</th>
                  <th className="text-center px-6 py-4 text-sm font-medium text-muted-foreground">Əməliyyatlar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-input">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center">
                      Yüklənir...
                    </td>
                  </tr>
                ) : error ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-destructive">{error}</td>
                  </tr>
                ) : questions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-muted-foreground">
                      Heç bir sual tapılmadı.
                    </td>
                  </tr>
                ) : (
                  questions.map((question) => (
                    <tr key={question.id} className="hover:bg-accent/50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex flex-col space-y-1">
                          <div className="font-medium text-foreground">{question.title}</div>
                          <p className="text-xs text-muted-foreground line-clamp-1">
                            {question.statement.slice(0, 100)}
                            {question.statement.length > 100 ? "…" : ""}
                          </p>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-xs text-muted-foreground block">
                          {question.topic || "—"}
                        </span>
                        {question.subtopic && (
                          <span className="text-xs text-muted-foreground block">
                            {question.subtopic}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4">
                        <Badge
                          variant="outline"
                          className={`text-xs ${DIFFICULTY_BADGE[question.difficulty ?? ""]}`}
                        >
                          {DIFFICULTY_LABEL[question.difficulty ?? ""] || question.difficulty}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 text-center">
                        <Badge variant="outline" className="text-xs">
                          {LEVEL_LABEL[question.level ?? ""] || question.level || "—"}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-xs text-muted-foreground block">
                          {SOURCE_TYPE_LABEL[question.sourceType ?? ""] || question.sourceType || "—"}
                        </span>
                        {question.sourceYear && (
                          <span className="text-xs text-muted-foreground block">
                            {question.sourceYear}
                          </span>
                        )}
                        {question.sourceProblemNumber && (
                          <span className="text-xs text-muted-foreground block">
                            problem {question.sourceProblemNumber}
                          </span>
                        )}
                      </td>
                      <td className="text-center px-6 py-4">
                        <input
                          type="checkbox"
                          checked={question.isPublished}
                          onChange={() => handleTogglePublish(question)}
                          disabled={saving}
                          className={`ml-2 rounded border-input ${question.isPublished ? "text-success" : ""}`}
                        />
                        <span className={`text-xs font-medium ml-2 ${question.isPublished ? "text-success" : "text-muted-foreground"}`}>
                          {question.isPublished ? "Görünür" : "Gizli"}
                        </span>
                      </td>
                      <td className="text-center px-6 py-4 space-x-2">
                        <button
                          onClick={() => handleEditQuestion(question)}
                          className="px-3 py-1.5 rounded-md border border-input text-xs font-medium text-accent hover:bg-accent/10 transition-colors disabled:opacity-50"
                          disabled={saving}
                        >
                          Redaktə
                        </button>
                        <button
                          onClick={() => handleDeleteQuestion(question.id, question.title)}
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

      {/* Modal: Question Editor */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-background/80 backdrop-blur-sm" />
          <div className="relative bg-surface border border-input rounded-xl shadow-2xl w-full max-w-4xl max-h-[95vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-foreground">
                {modalType === "add" ? "Yeni sual əlavə et" : "Sualı redaktə et"}
              </h2>
              <div className="flex items-center gap-2">
                {previewMode && (
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className="rounded-md p-2 text-muted-foreground hover:text-foreground transition-colors"
                    title="Preview-i bağla"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewMode(true)}
                  className="rounded-md p-2 text-muted-foreground hover:text-foreground transition-colors"
                  title="Şərti önizlə"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </button>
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
            </div>

            {previewMode ? (
              <div className="space-y-4">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-foreground">{formData.title}</h3>
                    <p className="text-xs text-muted-foreground">
                      {DIFFICULTY_LABEL[formData.difficulty]} •
                      {LEVEL_LABEL[formData.level]} •
                      {QUESTION_TYPE_LABEL[formData.questionType]}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewMode(false)}
                    className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent transition-colors"
                  >
                    Redaktəyə qayıt
                  </button>
                </div>
                <div className="bg-background p-6 rounded-lg border border-input min-h-[300px]">
                  <div className="prose prose-sm max-w-none text-foreground">
                    {formData.statement.split("\n").map((para, i) => (
                      <p key={i} className="mb-4 last:mb-0">
                        {renderMathSegments(parseMathSegments(para))}
                      </p>
                    ))}
                  </div>
                </div>
                {formData.solution && (
                  <div className="surface-warning rounded-lg p-4">
                    <h4 className="text-sm font-semibold text-warning mb-2">Həll / Izah</h4>
                    <div className="text-sm text-warning">
                      {formData.solution.split("\n").map((para, i) => (
                        <p key={i} className="mb-2 last:mb-0">
                          {renderMathSegments(parseMathSegments(para))}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
                {showChoiceFields && formData.choices.length > 0 && (
                  <div className="surface-info rounded-lg p-4">
                    <h4 className="text-sm font-semibold text-info mb-2">Cavab Variantsları</h4>
                    <ul className="space-y-2 text-sm">
                      {formData.choices.map((c, i) => (
                        <li key={c.id} className="flex items-center gap-2 text-info">
                          <span className="text-xs font-medium">{c.isCorrect ? "✓" : "○"}</span>
                          {i + 1}. <MathText text={c.text} />
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {images.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {images.map((img) => (
                      <img key={img.id} src={img.preview} alt="Question image" className="rounded border border-input object-cover h-24 w-full" />
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleFormSubmit} className="space-y-6">
                {/* Section 1: Statement */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                                    Məsələ Şərti
                    </CardTitle>
                    <CardDescription>
                      Başlıq, Şərti və riyazi izahlar ($$...$$ / $...$)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="editor-title">Başlıq</Label>
                      <Input
                        id="editor-title"
                        name="title"
                        type="text"
                        required
                        value={formData.title}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="Məsələn, Mexanika — A. Hərəkət"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-statement">Məsələ və şərti</Label>
                      <textarea
                        id="editor-statement"
                        name="statement"
                        rows={8}
                        required
                        value={formData.statement}
                        onChange={handleFormChange}
                        className="w-full font-mono text-sm rounded-md border border-input bg-background px-3 py-2 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        placeholder="Məsələnin tam şərti... Riyazi izahlar üçün $$...$$ və $...$ istifadə edin."
                      />
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Riyazi formulları üçün $$...$$ (blok) və $...$ (inline) simvollardan istifadə edə bilərsiniz.
                      </span>
                    </div>
                  </CardContent>
                </Card>

                {/* Section 2: Answer Type & Choices */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                      </svg>
                                    Cavab Növü
                    </CardTitle>
                    <CardDescription>
                      Sualın cavab formatını seçin
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="editor-questionType">Sual növü</Label>
                      <Select
                        id="editor-questionType"
                        name="questionType"
                        required
                        value={formData.questionType}
                        onChange={(e) => {
                          setFormData((prev) => {
                            const next = { ...prev, questionType: e.target.value }
                            // Reset choices when switching away from choice-based types
                            if (e.target.value !== "MULTIPLE_CHOICE" && e.target.value !== "MULTIPLE_SELECT") {
                              next.choices = []
                            }
                            return next
                          })
                        }}
                        className="w-full"
                      >
                        <option value="OPEN_ANSWER">Açıq cavab (yazılı)</option>
                        <option value="MULTIPLE_CHOICE">Tək seçimli (bir düzgün cavab)</option>
                        <option value="MULTIPLE_SELECT">Çoxlu seçimli (birden çox düzgün cavab)</option>
                        <option value="MATH_EXPRESSION">Riyazi ifadə</option>
                      </Select>
                    </div>

                    {showChoiceFields && (
                      <div className="space-y-3">
                        <Label className="text-sm font-medium text-muted-foreground">
                          Cavab Variantsları
                        </Label>
                        <div className="space-y-2">
                          {formData.choices.map((choice, index) => (
                            <div
                              key={choice.id}
                              className="flex items-center gap-2 border border-input rounded-lg p-3 bg-background"
                            >
                              <input
                                type={formData.questionType === "MULTIPLE_CHOICE" ? "radio" : "checkbox"}
                                checked={choice.isCorrect}
                                onChange={() => handleChoiceToggleCorrect(index)}
                                className="rounded border-input text-accent"
                              />
                              <MathChoiceField
                                id={`editor-choice-${choice.id}`}
                                label={`Variant ${index + 1}`}
                                value={choice.text}
                                onChange={(value) => handleChoiceChange(index, value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault()
                                    handleAddChoice()
                                  }
                                }}
                                placeholder={`Variant ${index + 1}`}
                                className="flex-1"
                              />
                              {formData.questionType === "MULTIPLE_SELECT" && (
                                <span className={`text-xs ${choice.isCorrect ? "text-success" : "text-muted-foreground"}`}>
                                  {choice.isCorrect ? "Düzgün" : ""}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemoveChoice(index)}
                                className="rounded-md p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                                disabled={formData.choices.length <= 1}
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={handleAddChoice}
                          className="px-3 py-2 rounded-md border border-dashed border-input text-sm text-muted-foreground hover:border-accent hover:text-accent transition-colors w-auto"
                        >
                          + Variant əlavə et
                        </button>
                        <p className="text-xs text-muted-foreground">
                          {formData.questionType === "MULTIPLE_CHOICE"
                            ? "Bir variantı düzgün işarələyin. Enter yeni variant əlavə edir."
                            : "Enter yeni düzgün variant əlavə edir; yanlış variantlar üçün düzgün işarəsini çıxarın."}
                        </p>
                      </div>
                    )}

                      {!showChoiceFields && formData.questionType !== "MATH_EXPRESSION" && (
                        <div className="space-y-2">
                          <Label htmlFor="editor-acceptedAnswers">Qəbul ediləcək cavablar</Label>
                          <textarea
                            id="editor-acceptedAnswers"
                            name="acceptedAnswers"
                            rows={3}
                            value={formData.acceptedAnswers}
                            onChange={handleFormChange}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                            placeholder="Her sətirdə bir cavab variantı yazın"
                          />
                          <span className="text-xs text-muted-foreground">
                            Yalnız yazılı cavab sualları üçün. Hər sətirdə bir qəbul oluna biləcək cavab.
                          </span>
                        </div>
                                                    )}

                                                    {formData.questionType === "MATH_EXPRESSION" && (
                                                      <div className="space-y-4 rounded-md border border-border p-3">
                                                        <div className="space-y-2">
                                                          <Label htmlFor="editor-math-answer">Düzgün riyazi ifadə</Label>
                                                          <MathExpressionField
                                                            id="editor-math-answer"
                                                            label="Düzgün riyazi ifadə"
                                                            value={mathAnswerLines[0] ?? ""}
                                                            onChange={updatePrimaryMathAnswer}
                                                            disabled={saving}
                                                          />
                                                        </div>
                                                        <div className="space-y-2">
                                                          <Label htmlFor="editor-math-alternatives">Digər qəbul edilən ifadələr</Label>
                                                          <MathExpressionListField
                                                            id="editor-math-alternatives"
                                                            label="Digər qəbul edilən ifadə"
                                                            value={mathAnswerLines.slice(1).join("\n")}
                                                            onChange={updateMathAlternatives}
                                                            disabled={saving}
                                                          />
                                                        </div>
                                                        <div className="space-y-2">
                                                          <Label htmlFor="editor-math-grading-mode">Yoxlama üsulu</Label>
                                                          <Select
                                                            id="editor-math-grading-mode"
                                                            name="mathGradingMode"
                                                            value={formData.mathGradingMode}
                                                            onChange={handleFormChange}
                                                            className="w-full"
                                                          >
                                                            <option value="symbolic">Riyazi ekvivalentlik</option>
                                                            <option value="numeric">Rəqəmsal dəqiqlik</option>
                                                          </Select>
                                                        </div>
                                                        {formData.mathGradingMode === "numeric" && (
                                                          <div className="space-y-2">
                                                            <Label htmlFor="editor-math-tolerance">Rəqəmsal tolerans (±)</Label>
                                                            <Input
                                                              id="editor-math-tolerance"
                                                              name="tolerance"
                                                              type="number"
                                                              min="0"
                                                              step="any"
                                                              value={formData.tolerance}
                                                              onChange={handleFormChange}
                                                              className="w-full"
                                                              placeholder="0.01"
                                                            />
                                                          </div>
                                                        )}
                                                      </div>
                                                    )}

                                                    {showTolerance && (
                        <div className="space-y-2">
                          <Label htmlFor="editor-tolerance">Rəqəmsal cavab üçün tolerans (±)</Label>
                          <Input
                            id="editor-tolerance"
                            name="tolerance"
                            type="number"
                            min="0"
                            step="any"
                            value={formData.tolerance}
                            onChange={handleFormChange}
                            className="w-full"
                            placeholder="0.01"
                          />
                          <span className="text-xs text-muted-foreground">
                            Məsələn, cavab 21 və tolerans 2 olduqda 19–23 arası cavablar qəbul edilir.
                          </span>
                                                    </div>
                                                    )}
                  </CardContent>
                </Card>

                {/* Section 3: Images */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L12 14l2l-3.586-3.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                                    Şəklər
                    </CardTitle>
                    <CardDescription>
                      Məsələ şərti üçün şəkil yükləyin (maksimum 5 MB)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="border-2 border-dashed border-input rounded-lg p-6 text-center hover:border-accent transition-colors group">
                      <input
                        id="editor-image"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImageFileChange}
                        className="sr-only"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById("editor-image")?.click()}
                        disabled={uploadingImage}
                        className="flex flex-col items-center justify-center gap-2 w-full py-4"
                      >
                        <svg className="w-8 h-8 text-muted-foreground group-hover:text-accent transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L12 14l2l-3.586-3.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        <span className="text-sm text-muted-foreground group-hover:text-foreground transition-colors">
                          Şəkil yükləyin
                        </span>
                      </button>
                      {uploadingImage && (
                        <p className="text-xs text-muted-foreground mt-2">Yüklənir…</p>
                      )}
                    </div>

                    {images.length > 0 && (
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                        {images.map((img, index) => (
                          <div key={img.id} className="relative group">
                            <img
                              src={img.preview}
                              alt="Question image"
                              className="rounded border border-input object-cover h-24 w-full"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveImage(index)}
                              className="absolute -top-2 -right-2 rounded-full bg-destructive text-white px-1.5 py-0.5 text-xs transition-opacity"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Section 4: Solution / Explanation */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                                    Həll / Izah
                    </CardTitle>
                    <CardDescription>
                      Təlimatçı / tələbələr üçün ətraflı izah (isteyə bağlı)
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Label htmlFor="editor-solution">Həll və izah</Label>
                    <textarea
                      id="editor-solution"
                      name="solution"
                      rows={5}
                      value={formData.solution}
                      onChange={handleFormChange}
                      className="w-full font-mono text-sm rounded-md border border-input bg-background px-3 py-2 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      placeholder="Cavabın düzgün olmasına görə izahı..."
                    />
                  </CardContent>
                </Card>

                {/* Section 5: Metadata */}
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 3.055A9.001 9.001 0 1020.945 13H11zm-7.143 2.484c-.886.442-1.514 1.177-1.902 2.037a6 6 0 00-.334 1.563c-.025.327-.05.656-.05.986 0 .553.124 1.09.334 1.563.388.86 1.016 1.595 1.902 2.037 1.438.727 2.922 1.312 4.392 1.754q.293.088.597.148c.183.038.364.09.544.143.316.095.621.205.916.313a10 10 0 003.452.636c.725.112 1.452.214 2.183.295q1.08.162 2.166.254.694.06 1.391.096c.349.018.697.033 1.043.033h.293c.676 0 1.353-.029 2.024-.085.772-.065 1.533-.172 2.282-.315q1.042-.268 2.06-.614c.562-.24 1.1-.528 1.616-.854q.773-.486 1.49-1.087c.359-.3.696-.624 1.013-.966a10.043 10.043 0 003.434-3.434c.342-.317.666-.654.966-1.013q.602-.717 1.087-1.49c.326-.515.614-1.054.854-1.616a10 10 0 00.614-2.06c.143-.749.25-1.497.295-2.182a10 10 0 00-.143-.544c-.108-.304-.218-.602-.313-.916a10 10 0 00-.636-3.452c-.081-.731-.183-1.458-.295-2.183a10 10 0 00-.085-2.024c0-.346.015-.694.033-1.043q.036-.697.096-1.391c.04-.711.142-1.418.254-2.166a10 10 0 00-.148-.597c-.442-1.47-1.027-2.954-1.754-4.392a10 10 0 00-2.037-1.902c-.473-.21-.992-.364-1.563-.334a10 10 0 00-1.563-.334c-.33-.062-.66-.138-.986-.187A10 10 0 003 12c0 .33.015.658.05.986q.119 1.014.334 1.563c.388.86 1.016 1.595 1.902 2.037 1.47.742 2.954 1.027 4.392 1.754q1.013.511 2.037 1.902c.326.159.646.299.963.425" />
                      </svg>
                                    Meta Məlumatlar
                    </CardTitle>
                    <CardDescription>
                      Mövzu, qiylabilirlik, səviyyə və mənbə
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="editor-topic">Mövzu</Label>
                      <Input
                        id="editor-topic"
                        name="topic"
                        type="text"
                        required
                        value={formData.topic}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="Meksanika"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-subtopic">Alt mövzu (isteyə bağlı)</Label>
                      <Input
                        id="editor-subtopic"
                        name="subtopic"
                        type="text"
                        value={formData.subtopic}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="Hərəkət əlemleri"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-difficulty">Qiylabilirlik</Label>
                      <Select
                        id="editor-difficulty"
                        name="difficulty"
                        required
                        value={formData.difficulty}
                        onChange={handleFormChange}
                        className="w-full"
                      >
                        <option value="easy">Asan</option>
                        <option value="medium">Orta</option>
                        <option value="hard">Çətin</option>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-level">Kateqoriya (səviyyə)</Label>
                      <Select
                        id="editor-level"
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
                      <Label htmlFor="editor-sourceType">Mənbə növü</Label>
                      <Select
                        id="editor-sourceType"
                        name="sourceType"
                        required
                        value={formData.sourceType}
                        onChange={handleFormChange}
                        className="w-full"
                      >
                        <option value="original">Orijinal</option>
                        <option value="contest">Kontestdən</option>
                        <option value="past_paper">Keçmiş imtahandan</option>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-sourceYear">İl (isteyə bağlı)</Label>
                      <Input
                        id="editor-sourceYear"
                        name="sourceYear"
                        type="number"
                        value={formData.sourceYear}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="2024"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-sourceProblemNumber">Məsələ nömrəsi (isteyə bağlı)</Label>
                      <Input
                        id="editor-sourceProblemNumber"
                        name="sourceProblemNumber"
                        type="number"
                        value={formData.sourceProblemNumber}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="3"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-source">Mənbə adı (isteyə bağlı)</Label>
                      <Input
                        id="editor-source"
                        name="source"
                        type="text"
                        value={formData.source}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="Mənbə adı"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="editor-pdfUrl">PDF linki (isteyə bağlı)</Label>
                      <Input
                        id="editor-pdfUrl"
                        name="pdfUrl"
                        type="url"
                        value={formData.pdfUrl}
                        onChange={handleFormChange}
                        className="w-full"
                        placeholder="https://..."
                      />
                    </div>
                  </CardContent>
                </Card>

                {/* Section 6: Publish */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      id="editor-isPublished"
                      name="isPublished"
                      type="checkbox"
                      checked={formData.isPublished}
                      onChange={(e) => handleIsPublishedChange(e.target.checked)}
                      className="rounded border-input"
                    />
                    <Label htmlFor="editor-isPublished" className="text-sm font-medium text-muted-foreground">
                      Görünür et (/problems-də göstəriləcək)
                    </Label>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Yalnız nəşr olunan suallar tələbələr üçün görünür olacaq.
                  </p>
                </div>

                <div className="flex justify-end space-x-3 mt-8 pt-6 border-t border-input">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 rounded-md border border-input bg-background text-foreground font-medium hover:bg-accent hover:text-accent-foreground transition-colors disabled:opacity-50"
                    disabled={saving}
                  >
                    Ləğv et
                  </button>
                  <Button type="submit" disabled={saving} className="w-auto">
                    {saving ? "Saxlanır…" : modalType === "add" ? "Əlavə et" : "Yadda saxla"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function renderMathSegments(segments: ReturnType<typeof parseMathSegments>) {
  return (
    <>
      {segments.map((seg, i) => {
        if (seg.type === "text") {
          return <span key={i}>{seg.content}</span>
        }
        return (
          <KaTeX
            key={i}
            expression={seg.content}
            displayMode={seg.display ?? false}
            throwOnError={false}
          />
        )
      })}
    </>
  )
}
