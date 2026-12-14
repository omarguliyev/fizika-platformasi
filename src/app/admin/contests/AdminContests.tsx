"use client"

import Image from "next/image"
import { useCallback, useEffect, useState } from "react"

import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label, Select } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { ContestLogo } from "@/components/contests/contest-logo"
import { MathExpressionField } from "@/components/MathExpressionField"
import { MathChoiceField } from "@/components/MathChoiceField"
import { MathExpressionListField } from "@/components/MathExpressionListField"
import { MathText } from "@/components/MathText"
import { getEffectiveContestStatus } from "@/lib/contests"

type ContestSummary = {
  id: string
  title: string
  description: string | null
  status: "DRAFT" | "PUBLISHED" | "COMPLETED"
  effectiveStatus: string
  level: string | null
  startsAt: string | null
  endsAt: string | null
  publishToProblemset: boolean
  progressionEnabled: boolean
  isRated: boolean
  awardsXp: boolean
  finalizedAt: string | null
  finalizationStatus: string
  finalizationError: string | null
  _count: { questions: number; enrollments: number }
}

const CONTESTS_PER_PAGE = 10

type ContestPage = {
  contests: ContestSummary[]
  count: number
}

function parseFinalizationRuns(payload: unknown): FinalizationRun[] {
  if (!Array.isArray(payload)) throw new Error("Yekunlaşdırma tarixçəsi düzgün deyil.")
  return payload.map((value) => {
    if (
      !isRecord(value) ||
      typeof value.id !== "string" ||
      typeof value.initiatedVia !== "string" ||
      typeof value.status !== "string" ||
      typeof value.startedAt !== "string"
    ) {
      throw new Error("Yekunlaşdırma tarixçəsi düzgün deyil.")
    }
    return {
      id: value.id,
      initiatedBy: typeof value.initiatedBy === "string" ? value.initiatedBy : null,
      initiatedVia: value.initiatedVia,
      status: value.status,
      failedStep: typeof value.failedStep === "string" ? value.failedStep : null,
      errorCode: typeof value.errorCode === "string" ? value.errorCode : null,
      errorMessage: typeof value.errorMessage === "string" ? value.errorMessage : null,
      retryOf: typeof value.retryOf === "string" ? value.retryOf : null,
      startedAt: value.startedAt,
      completedAt: typeof value.completedAt === "string" ? value.completedAt : null,
    }
  })
}

type ContestQuestion = {
  id: string
  title: string
  statement: string
  imageUrl: string | null
  startingXp: number
  points: number
  acceptedAnswers: string
  contestAcceptedAnswers: string
  contestTolerance: number | null
  tolerance: number | null
  submissionType: "multiple_choice" | "multiple_select" | "open_answer" | "math_expression" | "solution_required"
  problemsetAnswerType: "multiple_choice" | "multiple_select" | "written" | "numerical" | "mathematical"
  contestMathGradingMode: "symbolic" | "numeric"
  problemsetMathGradingMode: "symbolic" | "numeric"
  includeInProblemset: boolean
  requireSolutionImages: boolean
  maxSolutionImages: number
  maxSolutionImageBytes: number
  choices: { id: string; text: string; isCorrect: boolean }[]
  problemsetChoices: { id: string; text: string; isCorrect: boolean }[]
  gradingRubric: { criterion: string; points: number }[]
  order: number
  _count: { solves: number; submissions: number }
}

type ChoiceDraft = { text: string; isCorrect: boolean }

type GradingSubmission = {
  id: string
  questionId: string
  questionTitle: string
  statement: string
  submissionType: string
  pointsMaximum: number
  rubric: { criterion: string; points: number }[]
  answer: string | null
  status: string
  points: number
  rubricScores: { points: number }[]
  evaluatorComment: string | null
  submittedAt: string
  username: string
  displayName: string | null
  images: string[]
}

type ContestRewardSettings = {
  starterXp: number
  scoreXpMultiplier: number
  positiveRatingXpMultiplier: number
  maxXp: number
  underperformanceRatingThreshold: number
  startingRating: number
  ratingK: number
  ratingScale: number
  maxRatingChange: number
}

type FinalizationRun = {
  id: string
  initiatedBy: string | null
  initiatedVia: string
  status: string
  failedStep: string | null
  errorCode: string | null
  errorMessage: string | null
  retryOf: string | null
  startedAt: string
  completedAt: string | null
}

const rewardSettingFields: {
  key: keyof ContestRewardSettings
  label: string
  description: string
  group: "xp" | "rating"
  min: number
  max: number
  step: number | "any"
}[] = [
  { key: "starterXp", label: "İlk uyğun kontest XP-si", description: "İstifadəçinin XP uyğunluğu olan ilk kontestini tamamlayanda alacağı birdəfəlik başlanğıc XP.", group: "xp", min: 0, max: 1000, step: 1 },
  { key: "scoreXpMultiplier", label: "CP payının XP əmsalı", description: "Maksimal CP-nin hər tam payına görə verilən XP. Məsələn, 80% nəticə bu əmsalın 80%-ni verir.", group: "xp", min: 0, max: 1000, step: 1 },
  { key: "positiveRatingXpMultiplier", label: "Müsbət reytinq artımının XP əmsalı", description: "Müsbət reytinq artımına əlavə edilən XP əmsalı; mənfi dəyişiklik XP-ni artırmır.", group: "xp", min: 0, max: 10, step: "any" },
  { key: "maxXp", label: "Kontest başına maksimal XP", description: "Bir kontestdən əldə edilə biləcək ən yüksək XP.", group: "xp", min: 0, max: 5000, step: 1 },
  { key: "underperformanceRatingThreshold", label: "XP verilməyən reytinq həddi", description: "Reytinq dəyişikliyi bu həddə və ya daha aşağı olduqda kontest XP-si verilmir.", group: "xp", min: -200, max: 0, step: 1 },
  { key: "startingRating", label: "Başlanğıc reytinq", description: "Həmin bölmədə əvvəlki reytinqi olmayan iştirakçı üçün başlanğıc göstərici.", group: "rating", min: 0, max: 5000, step: 1 },
  { key: "ratingK", label: "Reytinq dəyişmə həssaslığı", description: "Nəticənin gözləntidən fərqinin reytinqə nə qədər təsir etdiyini müəyyən edir.", group: "rating", min: 1, max: 200, step: 1 },
  { key: "ratingScale", label: "Reytinq müqayisə miqyası", description: "Fərqli reytinqli iştirakçıların gözlənilən nəticə müqayisəsinə təsir edir.", group: "rating", min: 100, max: 1000, step: 1 },
  { key: "maxRatingChange", label: "Kontest üzrə maksimal dəyişiklik", description: "Bir kontestdə reytinqin arta və ya azala biləcəyi yuxarı hədd.", group: "rating", min: 1, max: 200, step: 1 },
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function parseRewardSettings(value: unknown): ContestRewardSettings {
  const keys: (keyof ContestRewardSettings)[] = [
    "starterXp",
    "scoreXpMultiplier",
    "positiveRatingXpMultiplier",
    "maxXp",
    "underperformanceRatingThreshold",
    "startingRating",
    "ratingK",
    "ratingScale",
    "maxRatingChange",
  ]
  if (
    !isRecord(value) ||
    keys.some((key) => typeof value[key] !== "number" || !Number.isFinite(value[key]))
  ) {
    throw new Error("Kontest mükafat ayarları düzgün deyil.")
  }
  return Object.fromEntries(keys.map((key) => [key, value[key]])) as ContestRewardSettings
}

function parseGradingSubmissions(payload: unknown): GradingSubmission[] {
  if (!Array.isArray(payload)) throw new Error("Qiymətləndirmə növbəsi düzgün deyil.")
  return payload.map((value) => {
    if (
      !isRecord(value) ||
      typeof value.id !== "string" ||
      typeof value.questionId !== "string" ||
      typeof value.questionTitle !== "string" ||
      typeof value.statement !== "string" ||
      typeof value.submissionType !== "string" ||
      typeof value.pointsMaximum !== "number" ||
      typeof value.status !== "string" ||
      typeof value.points !== "number" ||
      typeof value.submittedAt !== "string" ||
      typeof value.username !== "string" ||
      !Array.isArray(value.rubric) ||
      !Array.isArray(value.images)
    ) {
      throw new Error("Qiymətləndirmə növbəsi düzgün deyil.")
    }
    const rubric = value.rubric.filter(
      (criterion): criterion is { criterion: string; points: number } =>
        isRecord(criterion) &&
        typeof criterion.criterion === "string" &&
        typeof criterion.points === "number",
    )
    const rubricScores = Array.isArray(value.rubricScores)
      ? value.rubricScores.filter(
          (score): score is { points: number } =>
            isRecord(score) && typeof score.points === "number",
        )
      : []
    const images = value.images.filter((image): image is string => typeof image === "string")
    return {
      id: value.id,
      questionId: value.questionId,
      questionTitle: value.questionTitle,
      statement: value.statement,
      submissionType: value.submissionType,
      pointsMaximum: value.pointsMaximum,
      rubric,
      answer: typeof value.answer === "string" ? value.answer : null,
      status: value.status,
      points: value.points,
      rubricScores,
      evaluatorComment: typeof value.evaluatorComment === "string" ? value.evaluatorComment : null,
      submittedAt: value.submittedAt,
      username: value.username,
      displayName: typeof value.displayName === "string" ? value.displayName : null,
      images,
    }
  })
}

function isContestSummary(value: unknown): value is ContestSummary {
  if (typeof value !== "object" || value === null) return false
  const contest = value as Record<string, unknown>
  const counts = contest._count

  return (
    typeof contest.id === "string" &&
    typeof contest.title === "string" &&
    (contest.description === null || typeof contest.description === "string") &&
    ["DRAFT", "PUBLISHED", "COMPLETED"].includes(String(contest.status)) &&
    typeof contest.effectiveStatus === "string" &&
    (contest.level === null || typeof contest.level === "string") &&
    (contest.startsAt === null || typeof contest.startsAt === "string") &&
    (contest.endsAt === null || typeof contest.endsAt === "string") &&
    typeof contest.publishToProblemset === "boolean" &&
    typeof contest.progressionEnabled === "boolean" &&
    typeof contest.isRated === "boolean" &&
    typeof contest.awardsXp === "boolean" &&
    (contest.finalizedAt === null || typeof contest.finalizedAt === "string") &&
    typeof contest.finalizationStatus === "string" &&
    (contest.finalizationError === null || typeof contest.finalizationError === "string") &&
    typeof counts === "object" &&
    counts !== null &&
    typeof (counts as Record<string, unknown>).questions === "number" &&
    typeof (counts as Record<string, unknown>).enrollments === "number"
  )
}

function parseContestList(payload: unknown): ContestPage {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    !("count" in payload)
  ) {
    throw new Error("Kontest serverindən düzgün cavab alınmadı.")
  }
  const contests = payload.data
  if (
    !Array.isArray(contests) ||
    !contests.every(isContestSummary) ||
    typeof payload.count !== "number" ||
    !Number.isInteger(payload.count) ||
    payload.count < 0
  ) {
    throw new Error("Kontest serverindən düzgün cavab alınmadı.")
  }
  return { contests, count: payload.count }
}

function getContestPageItems(currentPage: number, pageCount: number) {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index)
  if (currentPage <= 3) return [0, 1, 2, 3, 4, "end", pageCount - 1] as const
  if (currentPage >= pageCount - 4) {
    return [0, "start", pageCount - 5, pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1] as const
  }
  return [0, "start", currentPage - 1, currentPage, currentPage + 1, "end", pageCount - 1] as const
}

function responseError(payload: unknown, fallback: string) {
  if (
    typeof payload === "object" &&
    payload !== null &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error
  }
  return fallback
}

function localDateTime(value: string | null) {
  if (!value) return ""
  const date = new Date(value)
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16)
}

function statusBadge(status: "DRAFT" | "PUBLISHED" | "COMPLETED") {
  if (status === "PUBLISHED") {
    return <Badge variant="secondary" className="text-xs">Dərc olunub</Badge>
  }
  if (status === "COMPLETED") {
    return <Badge variant="outline" className="text-xs">Tamamlanıb</Badge>
  }
  return <Badge variant="outline" className="text-xs">Layihə</Badge>
}

function effectiveStatusBadge(effectiveStatus: string) {
  const variants: Record<string, "outline" | "secondary" | "default"> = {
    DRAFT: "outline",
    UPCOMING: "secondary",
    RUNNING: "default",
    FINISHED: "secondary",
    COMPLETED: "outline",
  }
  const labels: Record<string, string> = {
    DRAFT: "Layihə",
    UPCOMING: "Gələcək",
    RUNNING: "Davam edür",
    FINISHED: "Bitib",
    COMPLETED: "Tamamlanıb",
  }
  return (
    <Badge variant={variants[effectiveStatus] ?? "outline"} className="text-xs">
      {labels[effectiveStatus] ?? effectiveStatus}
    </Badge>
  )
}

function finalizationStatusBadge(status: string) {
  const labels: Record<string, string> = {
    NOT_STARTED: "Nəticələr gözlənilir",
    AWAITING_EVALUATION: "Qiymətləndirmə gözləyir",
    FINALIZING: "Yekunlaşdırılır",
    FINALIZED: "Nəticələr hazırdır",
    FAILED: "Yekunlaşdırma xətası",
  }
  const variant = status === "FAILED" ? "destructive" : status === "FINALIZED" ? "default" : "outline"
  return (
    <Badge variant={variant} className="text-xs">
      {labels[status] ?? status}
    </Badge>
  )
}

export default function AdminContests() {
  const [contests, setContests] = useState<ContestSummary[]>([])
  const [contestCount, setContestCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [currentTime, setCurrentTime] = useState<number | null>(null)
  const [selectedId, setSelectedId] = useState("")
  const [questions, setQuestions] = useState<ContestQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [showFinishOptions, setShowFinishOptions] = useState(false)
  const [gradingSubmissions, setGradingSubmissions] = useState<GradingSubmission[]>([])
  const [gradingScores, setGradingScores] = useState<Record<string, string[]>>({})
  const [gradingComments, setGradingComments] = useState<Record<string, string>>({})
  const [gradingLoading, setGradingLoading] = useState(false)
  const [gradingContestId, setGradingContestId] = useState("")
  const [finalizationRuns, setFinalizationRuns] = useState<FinalizationRun[]>([])
  const [finalizationRunsLoadedKey, setFinalizationRunsLoadedKey] = useState<string | null>(null)
  const [finalizationHistoryVersion, setFinalizationHistoryVersion] = useState(0)
  const [gradingSubmissionId, setGradingSubmissionId] = useState<string | null>(null)
  const [rewardSettings, setRewardSettings] = useState<ContestRewardSettings | null>(null)
  const [rewardSettingsLoading, setRewardSettingsLoading] = useState(true)
  const [rewardSettingsSaving, setRewardSettingsSaving] = useState(false)
  const [rewardSettingsError, setRewardSettingsError] = useState("")
  const [rewardSettingsNotice, setRewardSettingsNotice] = useState("")
  const finalizationRunsKey = selectedId
    ? `${selectedId}:${finalizationHistoryVersion}`
    : null
  const finalizationRunsLoading =
    finalizationRunsKey !== null && finalizationRunsLoadedKey !== finalizationRunsKey
  const visibleFinalizationRuns =
    finalizationRunsLoadedKey === finalizationRunsKey ? finalizationRuns : []
  const [newContestForm, setNewContestForm] = useState({
    title: "",
    description: "",
    level: "",
    publishToProblemset: true,
    progressionEnabled: true,
    isRated: true,
    awardsXp: true,
  })
  const [contestForm, setContestForm] = useState({
    title: "",
    description: "",
    level: "",
    startsAt: "",
    endsAt: "",
    status: "DRAFT" as "DRAFT" | "PUBLISHED" | "COMPLETED",
    publishToProblemset: true,
    progressionEnabled: true,
    isRated: true,
    awardsXp: true,
  })
  const [questionForm, setQuestionForm] = useState({
    title: "",
    statement: "",
    startingXp: "100",
    acceptedAnswers: "",
    contestAcceptedAnswers: "",
    contestTolerance: "",
    contestMathGradingMode: "symbolic" as "symbolic" | "numeric",
    problemsetMathGradingMode: "symbolic" as "symbolic" | "numeric",
    tolerance: "",
    submissionType: "open_answer" as ContestQuestion["submissionType"],
    choices: [{ text: "", isCorrect: true }] as ChoiceDraft[],
    problemsetAnswerType: "written",
    problemsetChoices: [{ text: "", isCorrect: true }] as ChoiceDraft[],
    includeInProblemset: true,
    requireSolutionImages: true,
    maxSolutionImages: "5",
    maxSolutionImageBytes: "5242880",
    imageUrl: "",
    gradingRubric: [] as { criterion: string; points: number }[],
  })
  const [questionImage, setQuestionImage] = useState<File | null>(null)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)

  useEffect(() => {
    const updateTime = () => setCurrentTime(Date.now())
    updateTime()
    const interval = window.setInterval(updateTime, 1000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    let active = true
    fetch(`/api/contests?admin=1&limit=${CONTESTS_PER_PAGE}&offset=${currentPage * CONTESTS_PER_PAGE}`)
      .then(async (response) => {
        const payload: unknown = await response.json()
        if (!response.ok) {
          throw new Error(responseError(payload, "Kontestləri yükləmək olmadı."))
        }
        const page = parseContestList(payload)
        if (active) {
          setContests(page.contests)
          setContestCount(page.count)
          if (page.contests.length) {
            setSelectedId((current) =>
              current ||
              page.contests.find((contest) => contest.status === "DRAFT")?.id ||
              page.contests[0].id,
            )
          }
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Kontestləri yükləmək olmadı.")
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [currentPage])

  useEffect(() => {
    let active = true
    fetch("/api/admin/contest-reward-settings")
      .then(async (response) => {
        const payload: unknown = await response.json()
        if (!response.ok) {
          throw new Error(responseError(payload, "Mükafat ayarlarını yükləmək olmadı."))
        }
        return parseRewardSettings(payload)
      })
      .then((settings) => {
        if (active) setRewardSettings(settings)
      })
      .catch((reason: unknown) => {
        if (active) {
          setRewardSettingsError(
            reason instanceof Error ? reason.message : "Mükafat ayarlarını yükləmək olmadı.",
          )
        }
      })
      .finally(() => {
        if (active) setRewardSettingsLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let active = true
    fetch(`/api/contests/${selectedId}/questions`)
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || "Sualları yükləmək olmadı.")
        return data as ContestQuestion[]
      })
      .then((detail) => {
        if (!active) return
        setQuestions(Array.isArray(detail) ? detail : [])
        const selected = contests.find((item) => item.id === selectedId)
        if (selected) {
          setContestForm({
            title: selected.title,
            description: selected.description ?? "",
            level: selected.level ?? "",
            startsAt: localDateTime(selected.startsAt),
            endsAt: localDateTime(selected.endsAt),
            status: selected.status,
            publishToProblemset: selected.publishToProblemset,
            progressionEnabled: selected.progressionEnabled,
            isRated: selected.isRated,
            awardsXp: selected.awardsXp,
          })
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Sualları yükləmək olmadı.")
      })
    return () => { active = false }
  }, [selectedId, contests])

  useEffect(() => {
    if (!selectedId) {
      return
    }
    let active = true
    const requestKey = `${selectedId}:${finalizationHistoryVersion}`
    fetch(`/api/contests/${selectedId}/finalization`)
      .then(async (response) => {
        const payload: unknown = await response.json()
        if (!response.ok) {
          throw new Error(responseError(payload, "Yekunlaşdırma tarixçəsini yükləmək olmadı."))
        }
        return parseFinalizationRuns(payload)
      })
      .then((runs) => {
        if (active) setFinalizationRuns(runs)
      })
      .catch((reason: unknown) => {
        if (active) {
          setFinalizationRuns([])
          setError(
            reason instanceof Error
              ? reason.message
              : "Yekunlaşdırma tarixçəsini yükləmək olmadı.",
          )
        }
      })
      .finally(() => {
        if (active) setFinalizationRunsLoadedKey(requestKey)
      })
    return () => { active = false }
  }, [selectedId, finalizationHistoryVersion])

  const loadGradingQueue = useCallback(async (contestId: string) => {
    const response = await fetch(`/api/contests/${contestId}/submissions`)
    const payload: unknown = await response.json()
    if (!response.ok) {
      throw new Error(responseError(payload, "Qiymətləndirmə növbəsini yükləmək olmadı."))
    }
    const contest = contests.find((item) => item.id === contestId)
    const canCorrectEvaluatedSubmissions =
      contest?.status === "COMPLETED" &&
      !contest.finalizedAt
    return parseGradingSubmissions(payload).filter(
      (submission) =>
        submission.submissionType === "solution_required" &&
        (submission.status !== "evaluated" || canCorrectEvaluatedSubmissions),
    )
  }, [contests])

  function setGradingQueue(submissions: GradingSubmission[]) {
    setGradingSubmissions(submissions)
    setGradingScores((current) => {
      const next = { ...current }
      for (const submission of submissions) {
        next[submission.id] ??= submission.rubric.map(
          (_criterion, index) => String(submission.rubricScores[index]?.points ?? 0),
        )
      }
      return next
    })
    setGradingComments((current) => {
      const next = { ...current }
      for (const submission of submissions) {
        next[submission.id] ??= submission.evaluatorComment ?? ""
      }
      return next
    })
  }

  useEffect(() => {
    if (!selectedId) {
      return
    }
    let active = true
    loadGradingQueue(selectedId)
      .then((submissions) => {
        if (active) {
          setGradingQueue(submissions)
          setGradingContestId(selectedId)
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Qiymətləndirmə növbəsini yükləmək olmadı.")
          setGradingContestId(selectedId)
        }
      })
    return () => { active = false }
  }, [selectedId, loadGradingQueue])

  async function refreshContests(selectId?: string, page = currentPage) {
    const response = await fetch(
      `/api/contests?admin=1&limit=${CONTESTS_PER_PAGE}&offset=${page * CONTESTS_PER_PAGE}`,
    )
    const payload: unknown = await response.json()
    if (!response.ok) {
      throw new Error(responseError(payload, "Kontestləri yükləmək olmadı."))
    }
    const result = parseContestList(payload)
    setContests(result.contests)
    setContestCount(result.count)
    if (selectId) setSelectedId(selectId)
  }

  function navigateToContestPage(page: number) {
    setLoading(true)
    setCurrentPage(page)
  }

  function getCurrentStatus(contest: ContestSummary) {
    return currentTime === null
      ? contest.effectiveStatus
      : getEffectiveContestStatus(
          contest.status,
          contest.startsAt,
          contest.endsAt,
          currentTime,
        )
  }

  async function createContest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch("/api/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newContestForm),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Kontesti yaradmaq olmadı.")
      setNewContestForm({
        title: "",
        description: "",
        level: "",
        publishToProblemset: true,
        progressionEnabled: true,
        isRated: true,
        awardsXp: true,
      })
      if (currentPage === 0) {
        await refreshContests(data.id, 0)
      } else {
        setSelectedId(data.id)
        setLoading(true)
        setCurrentPage(0)
      }
      setNotice("Kontest yaradıldı. İndi sual əlavə edin.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kontesti yaradmaq olmadı.")
    } finally {
      setSaving(false)
    }
  }

  async function saveContest(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId) return
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch(`/api/contests/${selectedId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contestForm),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Kontesti saxlamaq olmadı.")
      await refreshContests(selectedId)
      setNotice(data.status === "PUBLISHED" ? "Kontest dərc edildi." : "Kontest saxlanıldı.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kontesti saxlamaq olmadı.")
    } finally {
      setSaving(false)
    }
  }

  async function saveRewardSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!rewardSettings) return
    setRewardSettingsSaving(true)
    setRewardSettingsError("")
    setRewardSettingsNotice("")
    try {
      const response = await fetch("/api/admin/contest-reward-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rewardSettings),
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(responseError(payload, "Mükafat ayarlarını saxlamaq olmadı."))
      }
      setRewardSettings(parseRewardSettings(payload))
      setRewardSettingsNotice("Mükafat ayarları saxlanıldı. Davam edən kontestlər əvvəlki qaydalarını saxlayır.")
    } catch (reason) {
      setRewardSettingsError(
        reason instanceof Error ? reason.message : "Mükafat ayarlarını saxlamaq olmadı.",
      )
    } finally {
      setRewardSettingsSaving(false)
    }
  }

  function addChoice(field: "choices" | "problemsetChoices") {
    const multipleCorrect =
      field === "choices"
        ? questionForm.submissionType === "multiple_select"
        : questionForm.problemsetAnswerType === "multiple_select"
    setQuestionForm((current) => {
      const currentChoices = current[field]
      return {
        ...current,
        [field]: [
          ...currentChoices,
          {
            text: "",
            isCorrect:
              multipleCorrect || !currentChoices.some((choice) => choice.isCorrect),
          },
        ],
      }
    })
  }

  function updateChoice(
    field: "choices" | "problemsetChoices",
    index: number,
    update: Partial<ChoiceDraft>,
  ) {
    const multipleCorrect =
      field === "choices"
        ? questionForm.submissionType === "multiple_select"
        : questionForm.problemsetAnswerType === "multiple_select"
    setQuestionForm((current) => ({
      ...current,
      [field]: current[field].map((choice, choiceIndex) => {
        if (choiceIndex === index) return { ...choice, ...update }
        return update.isCorrect && !multipleCorrect
          ? { ...choice, isCorrect: false }
          : choice
      }),
    }))
  }

  function removeChoice(field: "choices" | "problemsetChoices", index: number) {
    setQuestionForm((current) => ({
      ...current,
      [field]: current[field].filter((_choice, choiceIndex) => choiceIndex !== index),
    }))
  }

  function resetQuestionForm() {
    setQuestionForm({
      title: "",
      statement: "",
      startingXp: "100",
      acceptedAnswers: "",
      contestAcceptedAnswers: "",
      contestTolerance: "",
      contestMathGradingMode: "symbolic",
      problemsetMathGradingMode: "symbolic",
      tolerance: "",
      submissionType: "open_answer",
      choices: [{ text: "", isCorrect: true }],
      problemsetAnswerType: "written",
      problemsetChoices: [{ text: "", isCorrect: true }],
      includeInProblemset: true,
      requireSolutionImages: true,
      maxSolutionImages: "5",
      maxSolutionImageBytes: "5242880",
      imageUrl: "",
      gradingRubric: [],
    })
    setQuestionImage(null)
    setEditingQuestionId(null)
  }

  function editQuestion(question: ContestQuestion) {
    setQuestionForm({
      title: question.title,
      statement: question.statement,
      startingXp: String(question.startingXp),
      acceptedAnswers: question.acceptedAnswers,
      contestAcceptedAnswers: question.contestAcceptedAnswers,
      contestTolerance: question.contestTolerance == null ? "" : String(question.contestTolerance),
      contestMathGradingMode: question.contestMathGradingMode ?? "symbolic",
      problemsetMathGradingMode: question.problemsetMathGradingMode ?? "symbolic",
      tolerance: question.tolerance == null ? "" : String(question.tolerance),
      submissionType: question.submissionType,
      choices: question.choices.length
        ? question.choices.map(({ text, isCorrect }) => ({ text, isCorrect }))
        : [{ text: "", isCorrect: true }],
      problemsetAnswerType: question.problemsetAnswerType ?? "written",
      problemsetChoices: question.problemsetChoices.length
        ? question.problemsetChoices.map(({ text, isCorrect }) => ({ text, isCorrect }))
        : [{ text: "", isCorrect: true }],
      includeInProblemset: question.includeInProblemset,
      requireSolutionImages: question.requireSolutionImages,
      maxSolutionImages: String(question.maxSolutionImages),
      maxSolutionImageBytes: String(question.maxSolutionImageBytes),
      imageUrl: question.imageUrl ?? "",
      gradingRubric: question.gradingRubric,
    })
    setEditingQuestionId(question.id)
    setQuestionImage(null)
    setError("")
    setNotice("")
    document.getElementById("contest-question-form")?.scrollIntoView({ behavior: "smooth" })
  }

  async function addQuestion(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedId) return
    setSaving(true)
    setError("")
    setNotice("")
    try {
      let imageUrl = questionForm.imageUrl
      if (questionImage) {
        const uploadData = new FormData()
        uploadData.append("file", questionImage)
        const uploadResponse = await fetch("/api/community-images/upload", { method: "POST", body: uploadData })
        const uploadResult = await uploadResponse.json()
        if (!uploadResponse.ok) throw new Error(uploadResult.error || "Sual şəklini yükləmək olmadı.")
        imageUrl = uploadResult.url
      }

      const response = await fetch(`/api/contests/${selectedId}/questions`, {
        method: editingQuestionId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...questionForm,
          tolerance: questionForm.tolerance ? Number(questionForm.tolerance) : null,
          contestTolerance: questionForm.contestTolerance ? Number(questionForm.contestTolerance) : null,
          editingQuestionId,
          submissionType: questionForm.submissionType,
          problemsetAnswerType: questionForm.problemsetAnswerType,
          choices: questionForm.choices,
          problemsetChoices: questionForm.problemsetChoices,
          maxSolutionImages: Number(questionForm.maxSolutionImages),
          maxSolutionImageBytes: Number(questionForm.maxSolutionImageBytes),
          imageUrl,
          level: selectedContest?.level,
          source_type: "contest",
          source_contest_id: selectedId,
        }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Sualı əlavə etmək olmadı.")
      const questionResponse = await fetch(`/api/contests/${selectedId}/questions`)
      const updatedQuestions = await questionResponse.json()
      if (!questionResponse.ok) throw new Error(updatedQuestions.error || "Sualları yeniləmək olmadı.")
      setQuestions(Array.isArray(updatedQuestions) ? updatedQuestions : [])
      const wasEditing = Boolean(editingQuestionId)
      resetQuestionForm()
      await refreshContests(selectedId)
      setNotice(wasEditing ? "Sual yeniləndi." : "Sual kontestə əlavə edildi.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sualı əlavə etmək olmadı.")
    } finally {
      setSaving(false)
    }
  }

  async function gradeSubmission(submission: GradingSubmission) {
    const contestId = selectedId
    const rawScores = gradingScores[submission.id] ?? []
    const scores = rawScores.map(Number)
    if (
      scores.length !== submission.rubric.length ||
      scores.some((score, index) =>
        !Number.isInteger(score) ||
        score < 0 ||
        score > submission.rubric[index].points,
      )
    ) {
      setError("Hər rubrika meyarı üçün icazə verilən tam bal daxil edin.")
      return
    }

    setGradingSubmissionId(submission.id)
    setError("")
    setNotice("")
    try {
      const response = await fetch(`/api/contests/${contestId}/submissions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: submission.id,
          rubricScores: scores.map((points) => ({ points })),
          comment: gradingComments[submission.id] ?? "",
        }),
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(responseError(payload, "Həlli qiymətləndirmək olmadı."))
      }
      setGradingQueue(await loadGradingQueue(contestId))
      setNotice("Qiymətləndirmə saxlanıldı; kontest xalları yeniləndi.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Həlli qiymətləndirmək olmadı.")
    } finally {
      setGradingSubmissionId(null)
    }
  }

  async function deleteQuestion(question: ContestQuestion) {
    if (!window.confirm(`“${question.title}” sualı qaralama kontestdən silinsin? İştirak tarixçəsi olan kontestlər dəyişdirilə bilməz.`)) return
    setError("")
    try {
      const response = await fetch(`/api/contests/${selectedId}/questions?questionId=${encodeURIComponent(question.id)}`, { method: "DELETE" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Sualı silmək olmadı.")
      setQuestions((current) => current.filter((item) => item.id !== question.id))
      await refreshContests(selectedId)
      setNotice("Sual kontestdən silindi.")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Sualı silmək olmadı.")
    }
  }

  async function deleteContest() {
    const selected = contests.find((contest) => contest.id === selectedId)
    const isFinished = selected?.status === "COMPLETED" ||
      (selected !== undefined && getCurrentStatus(selected) === "FINISHED")
    if (
      !selected ||
      !window.confirm(
        isFinished
          ? `“${selected.title}” bitmiş kontesti, iştirakçı cavabları və reytinq tarixçəsi silinsin? Qazanılmış XP və profil reytinqləri qalacaq, kontest mükafat tarixçəsi silinəcək.`
          : `“${selected.title}” qaralama kontesti silinsin? Yalnız iştirakçısı olmayan qaralamalar silinə bilər.`,
      )
    ) return
    setError("")
    try {
      const response = await fetch(`/api/contests/${selectedId}`, { method: "DELETE" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Kontesti silmək olmadı.")
      const remaining = contests.filter((contest) => contest.id !== selectedId)
      setContests(remaining)
      setContestCount((count) => Math.max(0, count - 1))
      setSelectedId(remaining[0]?.id ?? "")
      if (remaining.length === 0 && currentPage > 0) {
        setLoading(true)
        setCurrentPage((page) => page - 1)
      }
      setQuestions([])
      resetQuestionForm()
      setNotice(
        typeof data.warning === "string"
          ? data.warning
          : "Kontest və iştirakçı tarixçəsi silindi. Qazanılmış XP və cari profil reytinqləri saxlanıldı.",
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kontesti silmək olmadı.")
    }
  }

  async function finishContest(addToProblemset: boolean) {
    const selected = contests.find((contest) => contest.id === selectedId)
    if (!selected) return
    if (pendingManualEvaluations > 0) {
      setError("Kontesti yekunlaşdırmazdan əvvəl gözləyən həlləri qiymətləndirin.")
      return
    }
    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch(`/api/contests/${selectedId}/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ addToProblemset }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Kontesti bitirə bilmədik.")
      await refreshContests(selectedId)
      setFinalizationHistoryVersion((version) => version + 1)
      setQuestions([])
      setShowFinishOptions(false)
      const participantCount =
        typeof data.participantCount === "number" ? data.participantCount : 0
      const xpAwarded = typeof data.xpAwarded === "number" ? data.xpAwarded : 0
      const resultSummary =
        ` ${participantCount} iştirakçının yekun CP və reytinq nəticəsi saxlanıldı; ${xpAwarded} XP verildi.`
      const publicationSummary = addToProblemset
        ? " Uyğun suallar Məsələ toplusuna əlavə olunacaq."
        : " Suallar Məsələ toplusuna əlavə edilməyəcək."
      setNotice(`${resultSummary}${publicationSummary}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Kontesti bitirə bilmədik.")
    } finally {
      setSaving(false)
    }
  }

  async function reopenContestResults() {
    const selected = contests.find((contest) => contest.id === selectedId)
    if (
      !selected?.finalizedAt ||
      !window.confirm(
        `“${selected.title}” nəticələrini düzəliş üçün açmaq istəyirsiniz? Verilmiş XP saxlanılacaq, reytinq geri hesablanacaq. Düzəlişdən sonra kontesti yenidən finalizasiya etməlisiniz.`,
      )
    ) {
      return
    }

    setSaving(true)
    setError("")
    setNotice("")
    try {
      const response = await fetch(`/api/contests/${selectedId}/reopen-results`, {
        method: "POST",
      })
      const payload: unknown = await response.json()
      if (!response.ok) {
        throw new Error(responseError(payload, "Nəticələri düzəliş üçün açmaq olmadı."))
      }
      await refreshContests(selectedId)
      setFinalizationHistoryVersion((version) => version + 1)
      setNotice(
        "Verilmiş XP saxlanıldı. Reytinqi və nəticələri yeniləmək üçün qiymətləndirməni düzəldin, sonra kontesti yenidən finalizasiya edin.",
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Nəticələri düzəliş üçün açmaq olmadı.")
    } finally {
      setSaving(false)
    }
  }

  const selectedContest = contests.find((contest) => contest.id === selectedId)
  const canEditQuestions = selectedContest?.status === "DRAFT"
  const canDeleteContest =
    canEditQuestions ||
    selectedContest?.status === "COMPLETED" ||
    (selectedContest !== undefined && getCurrentStatus(selectedContest) === "FINISHED")
  const gradingQueueLoading = gradingLoading || (
    Boolean(selectedId) && gradingContestId !== selectedId
  )
  const visibleGradingSubmissions =
    gradingContestId === selectedId ? gradingSubmissions : []
  const pendingManualEvaluations = visibleGradingSubmissions.filter(
    (submission) => submission.status === "submitted" || submission.status === "under_review",
  ).length

  return (
    <section className="space-y-6">
      <header className="flex items-center gap-4">
        <ContestLogo className="h-14 w-14" />
        <div>
          <h2 className="text-2xl font-bold text-foreground">Kontestlər</h2>
          <p className="mt-1 text-muted-foreground">
            Kontest yaradın, sualları əlavə edin və hazır olduqda dərc edin.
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

      <form
        onSubmit={saveRewardSettings}
        className="space-y-4 rounded-xl border border-input bg-background p-5 shadow-sm"
      >
        <div>
          <h3 className="font-semibold text-foreground">Mükafat və reytinq qaydaları</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Bu qlobal qaydalar kontestdə ilk iştirakçı qoşulanda həmin kontest üçün sabitlənir. CP sual balıdır; XP və reytinq isə ayrıca yekun nəticələrdir.
          </p>
        </div>
        {rewardSettingsError && (
          <p role="alert" className="text-sm text-destructive">{rewardSettingsError}</p>
        )}
        {rewardSettingsNotice && (
          <p role="status" className="text-sm text-success">{rewardSettingsNotice}</p>
        )}
        {rewardSettingsLoading ? (
          <p className="text-sm text-muted-foreground">Mükafat ayarları yüklənir...</p>
        ) : rewardSettings ? (
          <>
            {(["xp", "rating"] as const).map((group) => (
              <details
                key={group}
                open={group === "xp"}
                className="rounded-lg border border-input p-4"
              >
                <summary className="cursor-pointer font-semibold text-foreground">
                  {group === "xp" ? "XP ayarları" : "Reytinq ayarları"}
                </summary>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {rewardSettingFields
                    .filter((field) => field.group === group)
                    .map((field) => (
                      <div key={field.key} className="space-y-2">
                        <Label className="text-xs text-muted-foreground">{field.label}</Label>
                        <Input
                          type="number"
                          min={field.min}
                          max={field.max}
                          step={field.step}
                          value={rewardSettings[field.key]}
                          onChange={(event) => {
                            const value = Number(event.target.value)
                            setRewardSettings((current) =>
                              current ? { ...current, [field.key]: value } : current,
                            )
                          }}
                        />
                        <p className="text-xs text-muted-foreground">{field.description}</p>
                      </div>
                    ))}
                </div>
              </details>
            ))}
            <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 text-sm">
              <p className="font-semibold text-foreground">Nümunə</p>
              <p className="mt-1 text-muted-foreground">
                İlk uyğun kontestini bitirən iştirakçı {rewardSettings.starterXp} XP alır.
                Sonrakı kontestdə 80% CP və +12 reytinq artımı olduqda təxmini XP:
                {" "}
                {Math.min(
                  rewardSettings.maxXp,
                  Math.max(
                    0,
                    Math.round(
                      rewardSettings.scoreXpMultiplier * 0.8 +
                      rewardSettings.positiveRatingXpMultiplier * 12,
                    ),
                  ),
                )}{" "}
                (kontest başına maksimum {rewardSettings.maxXp} XP).
              </p>
            </div>
            <Button type="submit" disabled={rewardSettingsSaving}>
              {rewardSettingsSaving ? "Saxlanılır..." : "Mükafat qaydalarını saxla"}
            </Button>
          </>
        ) : null}
      </form>

      <div className="grid gap-6 xl:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.6fr)]">
        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Kontestlərim</CardTitle>
            </CardHeader>
            <CardContent className="p-0 pt-4">
              <div className="mt-3 space-y-2">
                {loading ? (
                  <p className="text-sm text-muted-foreground">Yüklənir...</p>
                ) : contests.map((contest) => (
                  <button
                    key={contest.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(contest.id)
                      resetQuestionForm()
                      setError("")
                      setNotice("")
                    }}
                    className={cn(
                      "w-full rounded-lg border p-3 text-left transition text-sm",
                      selectedId === contest.id
                        ? "border-accent bg-accent/50 text-accent-foreground"
                        : "border-input text-muted-foreground hover:bg-accent/50"
                    )}
                  >
                    <div className="flex flex-col gap-1">
                      <span className="block font-medium text-foreground">{contest.title}</span>
                      <span className="flex justify-between text-xs text-muted-foreground">
                        <span>{statusBadge(contest.status)}</span>
                        <span>{effectiveStatusBadge(getCurrentStatus(contest))}</span>
                      </span>
                      <span>{finalizationStatusBadge(contest.finalizationStatus)}</span>
                      <span className="text-xs text-muted-foreground">
                        {contest._count.questions} sual · {contest._count.enrollments} nəfər
                      </span>
                    </div>
                  </button>
                ))}
                {!loading && contests.length === 0 && (
                  <p className="text-sm text-muted-foreground">Hələ kontest yoxdur.</p>
                )}
              </div>
              {!loading && contestCount > 0 && (
                <div className="mt-5 flex flex-col gap-3 border-t border-input px-4 pt-4 sm:px-0">
                  <p className="text-center text-xs text-muted-foreground">
                    {currentPage * CONTESTS_PER_PAGE + 1}–
                    {Math.min((currentPage + 1) * CONTESTS_PER_PAGE, contestCount)} / {contestCount} kontest
                  </p>
                  {Math.ceil(contestCount / CONTESTS_PER_PAGE) > 1 && (
                    <nav
                      aria-label="Kontest səhifələri"
                      className="flex flex-wrap items-center justify-center gap-1"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2"
                        aria-label="Əvvəlki səhifə"
                        disabled={currentPage === 0 || loading}
                        onClick={() => navigateToContestPage(currentPage - 1)}
                      >
                        ←
                      </Button>
                      {getContestPageItems(
                        currentPage,
                        Math.ceil(contestCount / CONTESTS_PER_PAGE),
                      ).map((item) =>
                        typeof item === "number" ? (
                          <Button
                            key={item}
                            type="button"
                            variant={item === currentPage ? "default" : "outline"}
                            size="sm"
                            className="h-8 min-w-8 px-2"
                            aria-label={`Səhifə ${item + 1}`}
                            aria-current={item === currentPage ? "page" : undefined}
                            disabled={loading}
                            onClick={() => navigateToContestPage(item)}
                          >
                            {item + 1}
                          </Button>
                        ) : (
                          <span key={item} aria-hidden="true" className="px-1 text-muted-foreground">
                            …
                          </span>
                        ),
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2"
                        aria-label="Növbəti səhifə"
                        disabled={
                          loading ||
                          currentPage >= Math.ceil(contestCount / CONTESTS_PER_PAGE) - 1
                        }
                        onClick={() => navigateToContestPage(currentPage + 1)}
                      >
                        →
                      </Button>
                    </nav>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <form onSubmit={createContest} className="space-y-3 rounded-xl border border-input bg-background p-5 shadow-sm">
            <h3 className="font-semibold text-foreground">Yeni kontest</h3>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Kontest adı</Label>
              <Input
                required
                maxLength={120}
                value={newContestForm.title}
                onChange={(event) => setNewContestForm({ ...newContestForm, title: event.target.value })}
                className="w-full"
                placeholder="Məsələn, Mexanika — 1-ci tur"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Qısa təsvir</Label>
              <textarea
                value={newContestForm.description}
                onChange={(event) => setNewContestForm({ ...newContestForm, description: event.target.value })}
                rows={3}
                maxLength={5000}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                placeholder="Kontest iştirakçılarına görünəcək məlumat..."
              />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-medium text-muted-foreground">Kateqoriya</Label>
              <Select
                value={newContestForm.level}
                onChange={(event) =>
                  setNewContestForm({ ...newContestForm, level: event.target.value })
                }
                className="w-full"
              >
                <option value="">Kateqoriya seçin</option>
                <option value="JUNIOR">Junior</option>
                <option value="SENIOR">Senior</option>
                <option value="BOTH">Hər iki bölmə</option>
              </Select>
            </div>
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input
              type="checkbox"
              checked={newContestForm.publishToProblemset}
              onChange={(event) => setNewContestForm({
                ...newContestForm,
                publishToProblemset: event.target.checked,
              })}
              />
              <span>
              Kontest bitdikdən sonra uyğun sualları Məsələ toplusuna əlavə et
              <span className="mt-1 block text-xs text-muted-foreground">
                Suallar bitmə vaxtına qədər ümumi Məsələ toplusunda görünməyəcək.
              </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={newContestForm.progressionEnabled}
                onChange={(event) => setNewContestForm({
                  ...newContestForm,
                  progressionEnabled: event.target.checked,
                })}
              />
              <span>
                Kontest nəticəsi üzrə inkişafı aktiv et
                <span className="mt-1 block text-xs text-muted-foreground">
                  CP yalnız nəticədir; XP yalnız bitirəndə bir dəfə verilir.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={newContestForm.isRated}
                disabled={!newContestForm.progressionEnabled}
                onChange={(event) => setNewContestForm({
                  ...newContestForm,
                  isRated: event.target.checked,
                })}
              />
              <span>Junior/Senior reytinqini hesabla</span>
            </label>
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={newContestForm.awardsXp}
                disabled={!newContestForm.progressionEnabled}
                onChange={(event) => setNewContestForm({
                  ...newContestForm,
                  awardsXp: event.target.checked,
                })}
              />
              <span>Nəticəyə görə XP ver</span>
            </label>
            <Button type="submit" disabled={saving} className="w-full">
              {saving ? "Yaradılır..." : "Kontest yarat"}
            </Button>
          </form>
        </aside>

        {selectedContest ? (
          <div className="space-y-6">
            <form onSubmit={saveContest} className="space-y-4 rounded-xl border border-input bg-background p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h3 className="text-lg font-bold text-foreground">Kontest məlumatları</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    İştirakçılar kontestə qoşulduqdan sonra suallar dəyişdirilə bilməz. Əvvəlcə layihə vəziyyətinə qaytarın.
                  </p>
                </div>
                {canDeleteContest && (
                  <button
                    type="button"
                    onClick={deleteContest}
                    className="rounded-md border border-destructive/50 px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                  >
                    Kontesti sil
                  </button>
                )}
                {selectedContest &&
                  selectedContest.finalizationStatus !== "FINALIZED" &&
                  (getCurrentStatus(selectedContest) === "FINISHED" ||
                    selectedContest.status === "COMPLETED") && (
                    <button
                      type="button"
                      onClick={() => setShowFinishOptions(true)}
                      disabled={saving}
                      className="rounded-md border border-accent/50 px-3 py-2 text-xs font-medium text-accent hover:bg-accent/10 transition-colors"
                    >
                      {selectedContest.finalizationStatus === "FAILED" ||
                      selectedContest.finalizationStatus === "AWAITING_EVALUATION"
                        ? "Yekunlaşdırmanı yenidən sına"
                        : "Kontesti yekunlaşdır"}
                    </button>
                  )}
                {selectedContest?.finalizedAt && (
                  <button
                    type="button"
                    onClick={() => void reopenContestResults()}
                    disabled={saving}
                    className="rounded-md border border-warning/50 px-3 py-2 text-xs font-medium text-warning hover:bg-warning/10 transition-colors"
                  >
                    Nəticələri düzəlt
                  </button>
                )}
              </div>
              {selectedContest.finalizationError && (
                <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                  Yekunlaşdırma xətası: {selectedContest.finalizationError}
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Ad</Label>
                  <Input
                    required
                    maxLength={120}
                    value={contestForm.title}
                    onChange={(event) => setContestForm({ ...contestForm, title: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="sm:col-span-2 space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Təsvir</Label>
                  <textarea
                    value={contestForm.description}
                    onChange={(event) => setContestForm({ ...contestForm, description: event.target.value })}
                    rows={3}
                    maxLength={5000}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Başlama vaxtı (istəyə bağlı)</Label>
                  <Input
                    type="datetime-local"
                    value={contestForm.startsAt}
                    onChange={(event) => setContestForm({ ...contestForm, startsAt: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Bitmə vaxtı (istəyə bağlı)</Label>
                  <Input
                    type="datetime-local"
                    value={contestForm.endsAt}
                    onChange={(event) => setContestForm({ ...contestForm, endsAt: event.target.value })}
                    className="w-full"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Görünürlük</Label>
                  <Select
                    value={contestForm.status}
                    onChange={(event) => setContestForm({ ...contestForm, status: event.target.value as "DRAFT" | "PUBLISHED" })}
                    className="w-full"
                  >
                    <option value="DRAFT">Layihə — gizli</option>
                    <option value="PUBLISHED">Dərc olunub — görünən</option>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Kateqoriya</Label>
                  <Select
                    value={contestForm.level}
                    onChange={(event) =>
                      setContestForm({ ...contestForm, level: event.target.value })
                    }
                    className="w-full"
                  >
                    <option value="">Kateqoriya seçin</option>
                    <option value="JUNIOR">Junior</option>
                    <option value="SENIOR">Senior</option>
                    <option value="BOTH">Hər iki bölmə</option>
                  </Select>
                </div>
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={contestForm.publishToProblemset}
                    onChange={(event) => setContestForm({
                      ...contestForm,
                      publishToProblemset: event.target.checked,
                    })}
                  />
                  <span>
                    Məsələ toplusuna əlavə et
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Aktiv olduqda, yalnız bitdikdən və answer config yoxlanandan sonra uyğun suallar dərc olunur.
                    </span>
                  </span>
                </label>
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={contestForm.progressionEnabled}
                    disabled={Boolean(selectedContest._count.enrollments) || Boolean(selectedContest.finalizedAt)}
                    onChange={(event) => setContestForm({
                      ...contestForm,
                      progressionEnabled: event.target.checked,
                    })}
                  />
                  <span>
                    Kontest nəticəsi üzrə inkişafı aktiv et
                    <span className="mt-1 block text-xs text-muted-foreground">
                      CP final hesabdır; account XP yalnız kontest bitəndə bir dəfə verilir.
                    </span>
                  </span>
                </label>
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={contestForm.isRated}
                    disabled={!contestForm.progressionEnabled || Boolean(selectedContest._count.enrollments) || Boolean(selectedContest.finalizedAt)}
                    onChange={(event) => setContestForm({
                      ...contestForm,
                      isRated: event.target.checked,
                    })}
                  />
                  <span>Junior/Senior reytinqini hesabla</span>
                </label>
                <label className="sm:col-span-2 flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={contestForm.awardsXp}
                    disabled={!contestForm.progressionEnabled || Boolean(selectedContest._count.enrollments) || Boolean(selectedContest.finalizedAt)}
                    onChange={(event) => setContestForm({
                      ...contestForm,
                      awardsXp: event.target.checked,
                    })}
                  />
                  <span>Nəticəyə görə XP ver</span>
                </label>
              </div>
              {selectedContest._count.enrollments > 0 && (
                <p className="text-xs text-muted-foreground">
                  İştirak başladıqdan sonra bölmə, reytinq və XP qaydaları sabitlənir.
                </p>
              )}
              <Button type="submit" disabled={saving} className="w-full">
                {saving ? "Saxlanır..." : "Məlumatları saxla"}
              </Button>
              {canEditQuestions && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Dərc etməzdən əvvəl ən azı bir sual və cavab açarı əlavə edin.
                </p>
              )}
            </form>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-semibold text-foreground">Suallar ({questions.length})</CardTitle>
              </CardHeader>
              <CardContent className="p-0 pt-4">
                <div className="mt-4 space-y-3">
                  {questions.map((question, index) => (
                    <details key={question.id} className="rounded-lg border border-input p-4">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                        <span className="font-medium text-foreground">{index + 1}. {question.title}</span>
                        <span className="text-xs text-muted-foreground">
                            {question._count.solves} həll · {question._count.submissions} cavab · {question.points} bal · {question.submissionType}
                        </span>
                      </summary>
                      <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{question.statement}</p>
                      {question.imageUrl && (
                        <a
                          href={question.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs text-accent underline decoration-accent/30 hover:decoration-accent"
                        >
                          Sual şəklinə bax
                        </a>
                      )}
                      {question.submissionType === "open_answer" && (
                        <p className="mt-3 text-sm font-medium text-foreground">
                          Kontest cavab açarı: {question.contestAcceptedAnswers.split("\n").join(" · ")}
                        </p>
                      )}
                      {question.choices.length > 0 && (
                        <div className="mt-3 space-y-1 text-sm">
                          <p className="font-medium text-foreground">Kontest variantları</p>
                          {question.choices.map((choice, choiceIndex) => (
                            <p key={choice.id} className={choice.isCorrect ? "text-success" : "text-muted-foreground"}>
                              {choiceIndex + 1}. <MathText text={choice.text} />{choice.isCorrect ? " — düzgün" : ""}
                            </p>
                          ))}
                        </div>
                      )}
                      {(question.acceptedAnswers || question.choices.length > 0) && (
                        <p className="mt-3 text-xs text-muted-foreground">
                          Məsələ toplusu cavab açarı: {question.acceptedAnswers.split("\n").join(" · ") || "variantlarla müəyyən edilir"}
                        </p>
                      )}
                      {question.tolerance !== null && (
                        <p className="mt-1 text-xs text-muted-foreground">Məsələ toplusu rəqəmsal dəqiqliyi: ±{question.tolerance}</p>
                      )}
                      {question.contestTolerance !== null && (
                        <p className="mt-1 text-xs text-muted-foreground">Kontest rəqəmsal dəqiqliyi: ±{question.contestTolerance}</p>
                      )}
                      {question.submissionType === "solution_required" && (
                        <p className="mt-3 text-sm text-muted-foreground">
                          Maksimum bal: {question.points}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-muted-foreground">
                        {question.includeInProblemset ? "Məsələ toplusuna əlavə ediləcək" : "Məsələ toplusundan çıxarılıb"}
                      </p>
                      {canEditQuestions && (
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => editQuestion(question)}
                            className="rounded-md border border-input px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent/50 transition-colors"
                          >
                            Redaktə et
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteQuestion(question)}
                            className="rounded-md border border-destructive/50 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 transition-colors"
                          >
                            Sualı sil
                          </button>
                        </div>
                      )}
                    </details>
                  ))}
                  {!questions.length && (
                    <p className="rounded-lg border border-input bg-muted p-4 text-xs text-muted-foreground">
                      Hələ sual əlavə olunmayıb.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <section className="space-y-4 rounded-xl border border-input bg-background p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-foreground">Əl ilə qiymətləndirmə</h3>
                  <p className="text-sm text-muted-foreground">
                    {selectedContest?.status === "COMPLETED" &&
                    !selectedContest.finalizedAt
                      ? `Düzəliş üçün əlçatan həll: ${visibleGradingSubmissions.length}`
                      : `Gözləyən həll: ${visibleGradingSubmissions.length}`}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={gradingQueueLoading}
                  onClick={() => {
                    setGradingLoading(true)
                    loadGradingQueue(selectedId)
                      .then((submissions) => {
                        setGradingQueue(submissions)
                        setGradingContestId(selectedId)
                      })
                      .catch((reason: unknown) =>
                        setError(reason instanceof Error ? reason.message : "Qiymətləndirmə növbəsini yükləmək olmadı."),
                      )
                      .finally(() => setGradingLoading(false))
                  }}
                >
                  {gradingQueueLoading ? "Yüklənir..." : "Növbəni yenilə"}
                </Button>
              </div>
              {gradingQueueLoading && !visibleGradingSubmissions.length ? (
                <p className="text-sm text-muted-foreground">Göndərişlər yüklənir...</p>
              ) : null}
              {!gradingQueueLoading && !visibleGradingSubmissions.length ? (
                <p className="rounded-lg border border-input bg-muted p-4 text-sm text-muted-foreground">
                  {selectedContest?.status === "COMPLETED" &&
                  !selectedContest.finalizedAt
                    ? "Düzəliş üçün əl ilə qiymətləndirilən həll yoxdur."
                    : "Qiymətləndirmə gözləyən əl yazısı həlli yoxdur."}
                </p>
              ) : null}
              {visibleGradingSubmissions.map((submission) => (
                <article key={submission.id} className="space-y-4 rounded-lg border border-input p-4">
                  <header className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-foreground">{submission.questionTitle}</h4>
                      <p className="text-sm text-muted-foreground">
                        {submission.displayName || submission.username} · {new Date(submission.submittedAt).toLocaleString("az-AZ")}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {submission.status === "submitted"
                        ? "Qiymətləndirmə gözləyir"
                        : submission.status === "evaluated" &&
                            submission.points > 0 &&
                            submission.points < submission.pointsMaximum
                          ? `Qismən qiymətləndirilib · ${submission.points} CP`
                          : submission.status === "evaluated"
                            ? `Qiymətləndirilib · ${submission.points} CP`
                            : submission.status}
                    </Badge>
                  </header>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{submission.statement}</p>
                  {submission.answer && (
                    <p className="whitespace-pre-wrap rounded-md bg-muted p-3 text-sm text-foreground">
                      <span className="font-semibold">İştirakçının qeydi:</span> {submission.answer}
                    </p>
                  )}
                  {submission.images.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {submission.images.map((image, index) => (
                        <a key={image} href={image} target="_blank" rel="noreferrer">
                          <Image
                            src={image}
                            alt={`${submission.questionTitle} — həll şəkli ${index + 1}`}
                            width={640}
                            height={360}
                            unoptimized
                            className="h-40 w-full rounded-md border border-border object-contain"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {submission.rubric.map((criterion, index) => (
                      <label key={`${criterion.criterion}-${index}`} className="space-y-1 text-sm">
                        <span className="block font-medium text-foreground">
                          {criterion.criterion} (0–{criterion.points})
                        </span>
                        <Input
                          type="number"
                          min="0"
                          max={criterion.points}
                          step="1"
                          value={gradingScores[submission.id]?.[index] ?? "0"}
                          onChange={(event) => setGradingScores((current) => {
                            const scores = [...(current[submission.id] ?? [])]
                            scores[index] = event.target.value
                            return { ...current, [submission.id]: scores }
                          })}
                          className="w-full"
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Maksimum bal: {submission.pointsMaximum}
                  </p>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium text-foreground">Qiymətləndirən qeydi (istəyə bağlı)</span>
                    <textarea
                      value={gradingComments[submission.id] ?? ""}
                      maxLength={5000}
                      rows={3}
                      onChange={(event) => setGradingComments((current) => ({
                        ...current,
                        [submission.id]: event.target.value,
                      }))}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  </label>
                  <Button
                    type="button"
                    disabled={gradingSubmissionId !== null || Boolean(selectedContest?.finalizedAt)}
                    onClick={() => void gradeSubmission(submission)}
                  >
                    {gradingSubmissionId === submission.id
                      ? "Qiymətləndirilir..."
                      : selectedContest?.finalizedAt
                        ? "Nəticələri əvvəlcə açın"
                        : submission.status === "evaluated"
                          ? "Qiymətləndirməni yenilə"
                          : "Qiyməti saxla"}
                  </Button>
                </article>
              ))}
            </section>

            <details className="rounded-xl border border-input bg-background p-5 shadow-sm">
              <summary className="cursor-pointer font-semibold text-foreground">
                Yekunlaşdırma və audit tarixçəsi
              </summary>
              <div className="mt-4 space-y-3">
                {finalizationRunsLoading ? (
                  <p className="text-sm text-muted-foreground">Tarixçə yüklənir...</p>
                ) : visibleFinalizationRuns.length ? (
                  visibleFinalizationRuns.map((run) => (
                    <article key={run.id} className="rounded-lg border border-input p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {finalizationStatusBadge(run.status === "succeeded"
                            ? "FINALIZED"
                            : run.status === "awaiting_evaluation"
                              ? "AWAITING_EVALUATION"
                              : run.status === "running"
                                ? "FINALIZING"
                                : "FAILED")}
                          <span className="text-muted-foreground">
                            {run.initiatedVia === "automatic"
                              ? "Avtomatik"
                              : run.initiatedVia === "retry"
                                ? "Yenidən cəhd"
                                : "Administrator"}
                          </span>
                        </div>
                        <time className="text-xs text-muted-foreground">
                          {new Date(run.startedAt).toLocaleString("az-AZ")}
                        </time>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Başladan: {run.initiatedBy ?? "Sistem"} · Addım: {run.failedStep ?? "tamamlandı"}
                        {run.retryOf ? ` · Təkrar edilən qeyd: ${run.retryOf}` : ""}
                      </p>
                      {run.errorMessage && (
                        <p className="mt-2 text-sm text-destructive">
                          {run.errorCode ? `${run.errorCode}: ` : ""}{run.errorMessage}
                        </p>
                      )}
                    </article>
                  ))
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Hələ yekunlaşdırma cəhdi qeydə alınmayıb.
                  </p>
                )}
              </div>
            </details>

            {canEditQuestions ? (
              <form id="contest-question-form" onSubmit={addQuestion} className="space-y-4 rounded-xl border border-input bg-background p-5 shadow-sm">
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-foreground">
                    {editingQuestionId ? "Sualı redaktə et" : "Sual əlavə et"}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Cavab variantlarını daxil edin; çoxseçimli sualda Enter yeni düzgün variant əlavə edir. Səhv variantı düzgün işarəsindən çıxarın.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Sualın adı</Label>
                  <Input
                    required
                    maxLength={120}
                    value={questionForm.title}
                    onChange={(event) => setQuestionForm({ ...questionForm, title: event.target.value })}
                    className="w-full"
                    placeholder="Məsələn, A. Hərəkət"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Məsələ və izah</Label>
                  <textarea
                    required
                    maxLength={20000}
                    value={questionForm.statement}
                    onChange={(event) => setQuestionForm({ ...questionForm, statement: event.target.value })}
                    rows={7}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    placeholder="Məsələnin tam şərtini daxil edin..."
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Kontest cavab formatı</Label>
                  <Select
                    value={questionForm.submissionType}
                    onChange={(event) => {
                      const submissionType = event.target.value as ContestQuestion["submissionType"]
                      setQuestionForm({
                        ...questionForm,
                        submissionType,
                        problemsetAnswerType:
                          submissionType === "solution_required"
                            ? questionForm.problemsetAnswerType
                            : submissionType === "open_answer"
                              ? "written"
                              : submissionType === "math_expression"
                                ? "mathematical"
                                : submissionType,
                      })
                    }}
                    className="w-full"
                  >
                    <option value="open_answer">Açıq cavab</option>
                    <option value="math_expression">Riyazi ifadə</option>
                    <option value="multiple_choice">Bir düzgün variant</option>
                    <option value="multiple_select">Bir neçə düzgün variant</option>
                    <option value="solution_required">Əl yazısı ilə həll şəkli</option>
                  </Select>
                </div>
                {questionForm.submissionType === "open_answer" && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Kontest üçün qəbul edilən cavablar (hər sətirdə biri)</Label>
                      <textarea
                        required
                        value={questionForm.contestAcceptedAnswers}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          contestAcceptedAnswers: event.target.value,
                        })}
                        rows={3}
                        placeholder={"9.8\n9,8\n9.81"}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Kontest rəqəmsal dəqiqliyi (istəyə bağlı)</Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={questionForm.contestTolerance}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          contestTolerance: event.target.value,
                        })}
                        placeholder="Məsələn, 0.01"
                      />
                    </div>
                  </>
                )}
                {questionForm.submissionType === "math_expression" && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Düzgün kontest riyazi ifadəsi</Label>
                      <MathExpressionField
                        id="contest-math-answer"
                        label="Düzgün kontest riyazi ifadəsi"
                        value={questionForm.contestAcceptedAnswers.split(/\r?\n/)[0] ?? ""}
                        onChange={(value) => {
                          const [, ...alternatives] = questionForm.contestAcceptedAnswers.split(/\r?\n/)
                          setQuestionForm({
                            ...questionForm,
                            contestAcceptedAnswers: [value, ...alternatives].join("\n"),
                          })
                        }}
                        disabled={saving}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Digər qəbul edilən ifadələr</Label>
                      <MathExpressionListField
                        id="contest-math-alternatives"
                        label="Digər qəbul edilən ifadə"
                        value={questionForm.contestAcceptedAnswers.split(/\r?\n/).slice(1).join("\n")}
                        onChange={(value) => {
                          const [primary = ""] = questionForm.contestAcceptedAnswers.split(/\r?\n/)
                          setQuestionForm({
                            ...questionForm,
                            contestAcceptedAnswers: [primary, value].join("\n"),
                          })
                        }}
                        disabled={saving}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Yoxlama üsulu</Label>
                      <Select
                        value={questionForm.contestMathGradingMode}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          contestMathGradingMode: event.target.value as "symbolic" | "numeric",
                        })}
                        className="w-full"
                      >
                        <option value="symbolic">Riyazi ekvivalentlik</option>
                        <option value="numeric">Rəqəmsal dəqiqlik</option>
                      </Select>
                    </div>
                    {questionForm.contestMathGradingMode === "numeric" && (
                      <div className="space-y-2">
                        <Label className="text-sm font-medium text-muted-foreground">Rəqəmsal dəqiqlik (±)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={questionForm.contestTolerance}
                          onChange={(event) => setQuestionForm({
                            ...questionForm,
                            contestTolerance: event.target.value,
                          })}
                          placeholder="Məsələn, 0.01"
                        />
                      </div>
                    )}
                  </>
                )}
                {(questionForm.submissionType === "multiple_choice" ||
                  questionForm.submissionType === "multiple_select") && (
                  <>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Kontest variantları</Label>
                      <div className="space-y-2">
                        {questionForm.choices.map((choice, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <MathChoiceField
                              key={`contest-choice-${editingQuestionId ?? "new"}-${index}`}
                              id={`contest-choice-${index}`}
                              label={`Kontest variantı ${index + 1}`}
                              value={choice.text}
                              onChange={(value) =>
                                updateChoice("choices", index, { text: value })
                              }
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault()
                                  addChoice("choices")
                                }
                              }}
                              maxLength={1000}
                              placeholder={`Variant ${index + 1}`}
                              className="flex-1"
                            />
                            <label className="flex shrink-0 items-center gap-1 text-xs text-foreground">
                              <input
                                type="checkbox"
                                checked={choice.isCorrect}
                                onChange={(event) =>
                                  updateChoice("choices", index, {
                                    isCorrect: event.target.checked,
                                  })
                                }
                              />
                              Düzgün
                            </label>
                            <button
                              type="button"
                              onClick={() => removeChoice("choices", index)}
                              aria-label={`${index + 1}. variantı sil`}
                              className="rounded-md border border-input px-2 py-1 text-sm text-muted-foreground hover:bg-accent/50"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                        <Button type="button" variant="outline" onClick={() => addChoice("choices")}>
                          Variant əlavə et
                        </Button>
                      </div>
                    </div>
                  </>
                )}
                {questionForm.submissionType === "solution_required" && (
                  <>
                    <label className="flex items-center gap-2 text-sm text-foreground">
                      <input
                        type="checkbox"
                        checked={questionForm.requireSolutionImages}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          requireSolutionImages: event.target.checked,
                        })}
                      />
                      Ən azı bir həll şəkli tələb et
                    </label>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Maksimum şəkil sayı</Label>
                      <Input
                        type="number"
                        min="1"
                        max="10"
                        value={questionForm.maxSolutionImages}
                        onChange={(event) => setQuestionForm({ ...questionForm, maxSolutionImages: event.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-muted-foreground">Maksimum hər şəkil ölçüsü (MB)</Label>
                      <Input
                        required
                        type="number"
                        min="0.5"
                        max="10"
                        step="0.5"
                        value={Number(questionForm.maxSolutionImageBytes) / 1048576}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          maxSolutionImageBytes: String(Math.round(Number(event.target.value) * 1048576)),
                        })}
                      />
                    </div>
                  </>
                )}
                {(questionForm.submissionType === "solution_required" ||
                  questionForm.submissionType === "math_expression") &&
                  questionForm.includeInProblemset && (
                <div className="space-y-2 sm:col-span-2 rounded-md border border-border p-3">
                  <Label className="text-sm font-semibold text-foreground">Kontestdən sonra Məsələ toplusu formatı</Label>
                  <Select
                    value={questionForm.problemsetAnswerType}
                    onChange={(event) => setQuestionForm({
                      ...questionForm,
                      problemsetAnswerType: event.target.value,
                    })}
                    className="w-full"
                  >
                    <option value="written">Açıq cavab</option>
                    <option value="numerical">Rəqəmsal cavab</option>
                    <option value="mathematical">Riyazi ifadə</option>
                    <option value="multiple_choice">Bir düzgün variant</option>
                    <option value="multiple_select">Bir neçə düzgün variant</option>
                  </Select>
                  {(questionForm.problemsetAnswerType === "written" ||
                    questionForm.problemsetAnswerType === "numerical") ? (
                    <textarea
                      value={questionForm.acceptedAnswers}
                      onChange={(event) => setQuestionForm({ ...questionForm, acceptedAnswers: event.target.value })}
                      rows={3}
                      placeholder={"Hər qəbul edilən cavab ayrı sətirdə"}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    />
                  ) : questionForm.problemsetAnswerType === "mathematical" ? (
                    <div className="space-y-3">
                      <MathExpressionField
                        id="problemset-math-answer"
                        label="Düzgün riyazi ifadə"
                        value={questionForm.acceptedAnswers.split(/\r?\n/)[0] ?? ""}
                        onChange={(value) => {
                          const [, ...alternatives] = questionForm.acceptedAnswers.split(/\r?\n/)
                          setQuestionForm({
                            ...questionForm,
                            acceptedAnswers: [value, ...alternatives].join("\n"),
                          })
                        }}
                        disabled={saving}
                      />
                      <MathExpressionListField
                        id="problemset-math-alternatives"
                        label="Digər qəbul edilən riyazi ifadə"
                        value={questionForm.acceptedAnswers.split(/\r?\n/).slice(1).join("\n")}
                        onChange={(value) => {
                          const [primary = ""] = questionForm.acceptedAnswers.split(/\r?\n/)
                          setQuestionForm({
                            ...questionForm,
                            acceptedAnswers: [primary, value].join("\n"),
                          })
                        }}
                        disabled={saving}
                      />
                      <Select
                        value={questionForm.problemsetMathGradingMode}
                        onChange={(event) => setQuestionForm({
                          ...questionForm,
                          problemsetMathGradingMode: event.target.value as "symbolic" | "numeric",
                        })}
                        className="w-full"
                      >
                        <option value="symbolic">Riyazi ekvivalentlik</option>
                        <option value="numeric">Rəqəmsal dəqiqlik</option>
                      </Select>
                      {questionForm.problemsetMathGradingMode === "numeric" && (
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          value={questionForm.tolerance}
                          onChange={(event) => setQuestionForm({
                            ...questionForm,
                            tolerance: event.target.value,
                          })}
                          placeholder="Rəqəmsal dəqiqlik, məsələn 0.01"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label className="text-xs text-muted-foreground">Məsələ toplusu variantları</Label>
                      {questionForm.problemsetChoices.map((choice, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <MathChoiceField
                            key={`problemset-choice-${editingQuestionId ?? "new"}-${index}`}
                            id={`problemset-choice-${index}`}
                            label={`Məsələ toplusu variantı ${index + 1}`}
                            value={choice.text}
                            onChange={(value) =>
                              updateChoice("problemsetChoices", index, {
                                text: value,
                              })
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault()
                                addChoice("problemsetChoices")
                              }
                            }}
                            maxLength={1000}
                            placeholder={`Variant ${index + 1}`}
                            className="flex-1"
                          />
                          <label className="flex shrink-0 items-center gap-1 text-xs text-foreground">
                            <input
                              type="checkbox"
                              checked={choice.isCorrect}
                              onChange={(event) =>
                                updateChoice("problemsetChoices", index, {
                                  isCorrect: event.target.checked,
                                })
                              }
                            />
                            Düzgün
                          </label>
                          <button
                            type="button"
                            onClick={() => removeChoice("problemsetChoices", index)}
                            aria-label={`${index + 1}. Məsələ toplusu variantını sil`}
                            className="rounded-md border border-input px-2 py-1 text-sm text-muted-foreground hover:bg-accent/50"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => addChoice("problemsetChoices")}
                      >
                        Variant əlavə et
                      </Button>
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={questionForm.includeInProblemset}
                      onChange={(event) => setQuestionForm({
                        ...questionForm,
                        includeInProblemset: event.target.checked,
                      })}
                    />
                    Bu sualı Məsələ toplusuna daxil et
                  </label>
                </div>
                )}
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-muted-foreground">Sual şəkli (istəyə bağlı)</Label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => setQuestionImage(event.target.files?.[0] ?? null)}
                    className="mt-1 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:font-medium file:text-accent-foreground"
                  />
                  <span className="mt-1 block text-xs text-muted-foreground">
                    JPG, PNG və ya WebP · maksimum 8 MB {questionImage ? `· ${questionImage.name}` : ""}
                  </span>
                  {questionForm.imageUrl && !questionImage && (
                    <div className="flex items-center gap-3 text-xs">
                      <a
                        href={questionForm.imageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent underline"
                      >
                        Mövcud şəklə bax
                      </a>
                      <button
                        type="button"
                        onClick={() => setQuestionForm({ ...questionForm, imageUrl: "" })}
                        className="text-destructive underline"
                      >
                        Şəkli sil
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">Maksimum bal / başlanğıc XP</Label>
                    <Input
                      required
                      type="number"
                      min="1"
                      max="100000"
                      value={questionForm.startingXp}
                      onChange={(event) => setQuestionForm({ ...questionForm, startingXp: event.target.value })}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-medium text-muted-foreground">Rəqəmsal dəqiqlik (istəyə bağlı)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={questionForm.tolerance}
                      onChange={(event) => setQuestionForm({ ...questionForm, tolerance: event.target.value })}
                      className="w-full"
                      placeholder="Məsələn, 0.01"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button type="submit" disabled={saving} className="w-full">
                    {saving
                      ? "Saxlanılır..."
                      : editingQuestionId
                        ? "Dəyişiklikləri saxla"
                        : "Sualı əlavə et"}
                  </Button>
                  {editingQuestionId && (
                    <Button type="button" variant="outline" onClick={resetQuestionForm}>
                      Redaktəni ləğv et
                    </Button>
                  )}
                </div>
              </form>
            ) : null}
            {showFinishOptions && selectedContest && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                role="presentation"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget && !saving) {
                    setShowFinishOptions(false)
                  }
                }}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="finish-contest-title"
                  className="w-full max-w-lg space-y-4 rounded-xl border border-border bg-background p-6 shadow-xl"
                >
                  <div>
                    <h3 id="finish-contest-title" className="text-lg font-bold text-foreground">
                      Kontesti bitirmək
                    </h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      “{selectedContest.title}” bitdikdən sonra suallarını Məsələ toplusuna əlavə etmək istəyirsiniz?
                    </p>
                    <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
                      <p>İştirakçılar: {selectedContest._count.enrollments}</p>
                      <p>Suallar: {selectedContest._count.questions}</p>
                      <p>Gözləyən əl ilə qiymətləndirmələr: {pendingManualEvaluations}</p>
                      {selectedContest._count.enrollments === 0 && (
                        <p className="mt-2">İştirakçı yoxdur; yekun cədvəl boş olacaq.</p>
                      )}
                      {pendingManualEvaluations > 0 && (
                        <p className="mt-2 text-destructive">
                          Yekunlaşdırmaqdan əvvəl bütün həlləri qiymətləndirin.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving || gradingQueueLoading || pendingManualEvaluations > 0}
                      onClick={() => setShowFinishOptions(false)}
                    >
                      Ləğv et
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={saving || gradingQueueLoading || pendingManualEvaluations > 0}
                      onClick={() => void finishContest(false)}
                    >
                      {saving ? "Bitirilir..." : "Yalnız bitir"}
                    </Button>
                    <Button
                      type="button"
                      disabled={saving || gradingQueueLoading || pendingManualEvaluations > 0}
                      onClick={() => void finishContest(true)}
                    >
                      {saving ? "Bitirilir..." : "Bitir və Məsələ toplusuna əlavə et"}
                    </Button>
                  </div>
                </section>
              </div>
            )}
        </div>
        ) : (
          <div className="rounded-xl border border-dashed border-input bg-background p-10 text-center">
            <p className="text-muted-foreground">
              Əvvəlcə soldakı formdan kontest yaradın və ya mövcud kontesti seçin.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(" ")
}
