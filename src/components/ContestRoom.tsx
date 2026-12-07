"use client"

import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useEffect, useRef } from "react"
import { ProblemDetailLayout } from "@/components/problems/problem-detail-layout"
import { ContestLogo } from "@/components/contests/contest-logo"
import { areContestResultsAvailable } from "@/lib/contests"
import { MathExpressionField } from "@/components/MathExpressionField"
import { MathText } from "@/components/MathText"
import {
  calculateContestQuestionDisplayPoints,
  updateContestAttemptScoreAfterQuestionChange,
} from "@/lib/contest-scoring"

type ContestQuestionView = {
  id: string
  title: string
  statement: string
  imageUrl: string | null
  difficulty: string | null
  startingXp: number
  points: number
  submissionType: "multiple_choice" | "multiple_select" | "open_answer" | "math_expression" | "solution_required"
  requireSolutionImages: boolean
  maxSolutionImages: number
  maxSolutionImageBytes: number
  choices: { id: string; text: string }[]
  correctCount: number
  writtenCount: number
  solvedPercent: number
  currentPoints: number
  solved: boolean
  xpAwarded: number
  submissionPenaltyPoints: number
  submissionStatus: string | null
  submissionIsCorrect: boolean | null
  submissionIsPractice: boolean
  submissionPoints: number
  submissionImages: string[]
}

type ContestView = {
  id: string
  title: string
  description: string | null
  status: string
  serverNow: string
  startsAt: string | null
  endsAt: string | null
  finalizedAt: string | null
  finalizationStatus: string
  pendingEvaluationCount: number
  progressionEnabled: boolean
  participantCount: number
  enrolled: boolean
  currentScore: number
  myResult: {
    ratingDivision: "JUNIOR" | "SENIOR" | null
    finalPoints: number
    maxPoints: number
    finalRank: number
    ratingBefore: number | null
    ratingChange: number
    ratingAfter: number | null
    xpAwarded: number
  } | null
  canEnroll: boolean
  isSignedIn: boolean
  questions: ContestQuestionView[]
}

type Feedback = { kind: "success" | "error"; text: string }

type SolutionFile = {
  file: File
  previewUrl: string
}

type RecoveredSubmission = {
  isCorrect: boolean
  questionPointsAwarded: number
  penaltyPoints: number
  writtenCount: number
}

async function waitForSubmissionOutcome(
  contestId: string,
  questionId: string,
  requestId: string,
): Promise<RecoveredSubmission | null> {
  const deadline = Date.now() + 15_000
  for (let attempt = 0; attempt < 30 && Date.now() < deadline; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(500, deadline - Date.now())))
    const controller = new AbortController()
    const timeout = setTimeout(
      () => controller.abort(),
      Math.max(1, Math.min(1_000, deadline - Date.now())),
    )
    try {
      const response = await fetch(`/api/contests/${contestId}`, {
        cache: "no-store",
        signal: controller.signal,
      })
      if (!response.ok) continue

      const data: unknown = await response.json()
      if (typeof data !== "object" || data === null || !("questions" in data)) continue
      const questions = data.questions
      if (!Array.isArray(questions)) continue
      const question = questions.find(
        (item) =>
          typeof item === "object" &&
          item !== null &&
          "id" in item &&
          item.id === questionId,
      )
      if (
        typeof question === "object" &&
        question !== null &&
        "submissionStatus" in question &&
        question.submissionStatus === "evaluated" &&
        "submissionRequestId" in question &&
        question.submissionRequestId === requestId &&
        "submissionIsCorrect" in question &&
        typeof question.submissionIsCorrect === "boolean" &&
        "submissionPoints" in question &&
        typeof question.submissionPoints === "number" &&
        "submissionPenaltyPoints" in question &&
        typeof question.submissionPenaltyPoints === "number" &&
        "writtenCount" in question &&
        typeof question.writtenCount === "number"
      ) {
        return {
          isCorrect: question.submissionIsCorrect,
          questionPointsAwarded: question.submissionPoints,
          penaltyPoints: question.submissionPenaltyPoints,
          writtenCount: question.writtenCount,
        }
      }
    } catch {
      // Retry transient failures until the bounded verification window expires.
    } finally {
      clearTimeout(timeout)
    }
  }
  return null
}

function formatTimeRemaining(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return {
    hours,
    minutes,
    seconds,
    totalSeconds,
  }
}

function formatContestDate(value: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Baku",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value))
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? ""

  return `${part("day")}.${part("month")}.${part("year")}, ${part("hour")}:${part("minute")}`
}

function getQuestionLabel(index: number): string {
  let number = index + 1
  let label = ""
  while (number > 0) {
    number -= 1
    label = String.fromCharCode(65 + (number % 26)) + label
    number = Math.floor(number / 26)
  }
  return label
}

function getDifficultyLabel(difficulty: string | null) {
  switch (difficulty) {
    case "easy": return "Asan"
    case "medium": return "Orta"
    case "hard": return "Çətin"
    default: return difficulty ?? "—"
  }
}

export function ContestRoom({
  contest: initialContest,
  activeQuestionId,
}: {
  contest: ContestView
  activeQuestionId: string | null
}) {
  const router = useRouter()
  const [contest, setContest] = useState(initialContest)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [selectedChoices, setSelectedChoices] = useState<Record<string, string[]>>({})
  const [solutionFiles, setSolutionFiles] = useState<Record<string, SolutionFile[]>>({})
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [pageError, setPageError] = useState("")
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const solutionPreviewUrlsRef = useRef<Record<string, string[]>>({})
  const submissionRequestIdsRef = useRef(
    new Map<string, { requestId: string; answer: string }>(),
  )
  const [contestTimeReady, setContestTimeReady] = useState(true)
  const [currentTime, setCurrentTime] = useState(() => {
    const serverTime = Date.parse(initialContest.serverNow)
    return Number.isFinite(serverTime) ? serverTime : Date.now()
  })
  const [timeRemaining, setTimeRemaining] = useState<{
    label: string
    hours: number
    minutes: number
    seconds: number
    finished: boolean
    notStarted: boolean
  } | null>(() => {
    const now = Date.parse(initialContest.serverNow)
    const start = initialContest.startsAt ? Date.parse(initialContest.startsAt) : null
    const end = initialContest.endsAt ? Date.parse(initialContest.endsAt) : null
    if (initialContest.status === "COMPLETED" || initialContest.finalizedAt || (end !== null && end <= now)) {
      return {
        label: "Kontest başa çatıb",
        hours: 0,
        minutes: 0,
        seconds: 0,
        finished: true,
        notStarted: false,
      }
    }
    if (start !== null && start > now) {
      return {
        label: "Başlayır",
        ...formatTimeRemaining(start - now),
        finished: false,
        notStarted: true,
      }
    }
    if (end !== null) {
      return {
        label: "Qalıb",
        ...formatTimeRemaining(end - now),
        finished: false,
        notStarted: false,
      }
    }
    return null
  })

  const notStarted = timeRemaining?.notStarted ?? false
  const finished = timeRemaining?.finished ?? false
  const resultsAvailable = areContestResultsAvailable(
    contest.endsAt,
    contest.finalizedAt,
    currentTime,
  )
  const canSubmit =
    contest.isSignedIn && contestTimeReady && !notStarted
  const isPracticeMode = finished
  function getLiveQuestionPoints(question: ContestQuestionView) {
    if (question.submissionType === "solution_required") {
      return question.points
    }
    return calculateContestQuestionDisplayPoints(
      question.points,
      question.writtenCount,
      contest.participantCount,
      null,
    )
  }
  const selectedQuestion = contest.questions.find(
    (question) => question.id === activeQuestionId,
  )
  const questionHref = (questionId: string) =>
    `/contests/${encodeURIComponent(contest.id)}?problem=${encodeURIComponent(
      questionId,
    )}`
  const contestStatus = contest.finalizedAt
    ? "Yekunlaşıb"
    : timeRemaining?.notStarted
      ? "Başlamayıb"
      : timeRemaining?.finished
        ? contest.finalizationStatus === "FAILED"
          ? "Yekunlaşdırma uğursuz oldu"
          : contest.pendingEvaluationCount > 0 ||
              contest.finalizationStatus === "AWAITING_EVALUATION"
            ? "Qiymətləndirmə gözlənilir"
            : "Yekunlaşdırılma gözlənilir"
        : timeRemaining
          ? "Aktivdir"
          : contest.status === "COMPLETED"
            ? "Yekunlaşıb"
            : "Yayımlanıb"
  const contestDuration = (() => {
    if (!contest.startsAt || !contest.endsAt) return null
    const durationMs = new Date(contest.endsAt).getTime() - new Date(contest.startsAt).getTime()
    if (!Number.isFinite(durationMs) || durationMs <= 0) return null
    const totalMinutes = Math.round(durationMs / 60_000)
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return hours ? `${hours} saat${minutes ? ` ${minutes} dəq.` : ""}` : `${minutes} dəq.`
  })()

  useEffect(() => {
    setContest(initialContest)
  }, [initialContest])

  useEffect(() => () => {
    Object.values(solutionPreviewUrlsRef.current).flat().forEach((url) => URL.revokeObjectURL(url))
  }, [])

  function setQuestionSolutionFiles(questionId: string, files: File[]) {
    solutionPreviewUrlsRef.current[questionId]?.forEach((url) => URL.revokeObjectURL(url))
    const solutionFiles = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }))
    solutionPreviewUrlsRef.current[questionId] = solutionFiles.map(({ previewUrl }) => previewUrl)
    setSolutionFiles((current) => ({ ...current, [questionId]: solutionFiles }))
  }

  function removeQuestionSolutionFile(questionId: string, fileIndex: number) {
    const previewUrls = solutionPreviewUrlsRef.current[questionId] ?? []
    if (previewUrls[fileIndex]) URL.revokeObjectURL(previewUrls[fileIndex])
    solutionPreviewUrlsRef.current[questionId] = previewUrls.filter((_, index) => index !== fileIndex)
    setSolutionFiles((current) => ({
      ...current,
      [questionId]: (current[questionId] ?? []).filter((_, index) => index !== fileIndex),
    }))
  }

  useEffect(() => {
    const serverTime = new Date(contest.serverNow).getTime()
    const clientOffset = Number.isFinite(serverTime)
      ? serverTime - Date.now()
      : 0
    function tick() {
      const current = Date.now() + clientOffset
      setCurrentTime(current)
      const s = contest.startsAt ? new Date(contest.startsAt).getTime() : null
      const e = contest.endsAt ? new Date(contest.endsAt).getTime() : null
      setContestTimeReady(true)

      if (
        contest.status === "COMPLETED" ||
        contest.finalizedAt ||
        (e !== null && e <= current)
      ) {
        setTimeRemaining({
          label: "Kontest başa çatıb",
          hours: 0,
          minutes: 0,
          seconds: 0,
          finished: true,
          notStarted: false,
        })
      } else if (s !== null && s > current) {
        const rem = formatTimeRemaining(s - current)
        setTimeRemaining({
          label: "Başlayır",
          ...rem,
          finished: false,
          notStarted: true,
        })
      } else if (e !== null) {
        const rem = formatTimeRemaining(e - current)
        setTimeRemaining({
          label: "Qalıb",
          ...rem,
          finished: false,
          notStarted: false,
        })
      } else {
        setTimeRemaining(null)
      }
    }

    tick()
    timerRef.current = setInterval(tick, 1000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [
    contest.endsAt,
    contest.finalizedAt,
    contest.serverNow,
    contest.startsAt,
    contest.status,
  ])

  async function enroll() {
    setBusy("enroll")
    setPageError("")
    try {
      const response = await fetch(`/api/contests/${contest.id}/enroll`, {
        method: "POST",
      })
      const data = await response.json()
      if (!response.ok) {
        if (response.status === 401) {
          const returnTo = `${window.location.pathname}${window.location.search}`
          router.push(`/login?callbackUrl=${encodeURIComponent(returnTo)}`)
          return
        }
        throw new Error(data.error || "Kontestə qoşulmaq olmadı.")
      }
      setContest((current) => ({
        ...current,
        enrolled: true,
        participantCount:
          current.participantCount + (response.status === 201 ? 1 : 0),
      }))
      router.refresh()
    } catch (reason) {
      setPageError(reason instanceof Error ? reason.message : "Kontestə qoşulmaq olmadı.")
    } finally {
      setBusy(null)
    }
  }

  async function submitAnswer(question: ContestQuestionView) {
    const selected = selectedChoices[question.id] ?? []
    const answer =
      question.submissionType === "multiple_choice" ||
      question.submissionType === "multiple_select"
        ? selected.join(",")
        : answers[question.id]?.trim() ?? ""
    const files = solutionFiles[question.id] ?? []
    if (
      question.submissionType === "solution_required" &&
      question.requireSolutionImages &&
      !files.length
    ) {
      setFeedback((current) => ({
        ...current,
        [question.id]: {
          kind: "error",
          text: "Ən azı bir həll şəkli əlavə edin.",
        },
      }))
      return
    }
    if (
      question.submissionType !== "solution_required" &&
      !answer
    ) {
      setFeedback((current) => ({
        ...current,
        [question.id]: { kind: "error", text: "Əvvəlcə cavabınızı yazın və ya variant seçin." },
      }))
      return
    }
    setBusy(question.id)
    setFeedback((current) => ({
      ...current,
      [question.id]: { kind: "success", text: "Cavabınız yoxlanılır..." },
    }))
    async function recoverAnswer(requestId: string): Promise<boolean> {
      const recovered = await waitForSubmissionOutcome(contest.id, question.id, requestId)
      if (!recovered) return false
      submissionRequestIdsRef.current.delete(question.id)

      if (recovered.isCorrect) {
        setContest((current) => {
          const previousQuestion = current.questions.find((item) => item.id === question.id)
          const previousQuestionScore = previousQuestion
            ? previousQuestion.submissionPoints + previousQuestion.submissionPenaltyPoints
            : 0
          const nextQuestionScore =
            recovered.questionPointsAwarded + recovered.penaltyPoints
          return {
            ...current,
            questions: current.questions.map((item) =>
              item.id === question.id
                ? {
                    ...item,
                    solved: true,
                    writtenCount: recovered.writtenCount,
                    submissionPoints: recovered.questionPointsAwarded,
                    submissionPenaltyPoints: recovered.penaltyPoints,
                    submissionIsCorrect: true,
                    submissionIsPractice: false,
                    submissionStatus: "evaluated",
                  }
                : item,
            ),
            currentScore: updateContestAttemptScoreAfterQuestionChange(
              current.currentScore,
              previousQuestionScore,
              nextQuestionScore,
            ),
          }
        })
        setFeedback((current) => {
          const next = { ...current }
          delete next[question.id]
          return next
        })
      } else {
        setContest((current) => {
          const previousQuestion = current.questions.find((item) => item.id === question.id)
          const previousQuestionScore = previousQuestion
            ? previousQuestion.submissionPoints + previousQuestion.submissionPenaltyPoints
            : 0
          const nextQuestionScore = recovered.penaltyPoints
          return {
            ...current,
            questions: current.questions.map((item) =>
              item.id === question.id
                ? {
                    ...item,
                    solved: false,
                    writtenCount: recovered.writtenCount,
                    submissionPoints: 0,
                    submissionPenaltyPoints: recovered.penaltyPoints,
                    submissionStatus: "evaluated",
                    submissionIsCorrect: false,
                    submissionIsPractice: false,
                  }
                : item,
            ),
            currentScore: updateContestAttemptScoreAfterQuestionChange(
              current.currentScore,
              previousQuestionScore,
              nextQuestionScore,
            ),
          }
        })
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: "error",
            text: "Bu cavab düzgün deyil. Kontest balınızdan 100 CP çıxıldı. Yenidən cəhd edin.",
          },
        }))
      }
      router.refresh()
      return true
    }
    let shouldRecoverAfterError = true
    let submissionRequestId: string | null = null
    try {
      const previousRequest = submissionRequestIdsRef.current.get(question.id)
      submissionRequestId =
        question.submissionType !== "solution_required"
          ? previousRequest?.answer === answer
            ? previousRequest.requestId
            : crypto.randomUUID()
          : null
      if (submissionRequestId) {
        submissionRequestIdsRef.current.set(question.id, {
          requestId: submissionRequestId,
          answer,
        })
      }
      const requestBody =
        question.submissionType === "solution_required"
          ? (() => {
              const formData = new FormData()
              formData.set("answer", answer)
              files.forEach(({ file }) => formData.append("images", file))
              return formData
            })()
          : JSON.stringify({ answer, submissionRequestId })
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15_000)
      let response: Response
      try {
        response = await fetch(`/api/contests/${contest.id}/questions/${question.id}/submit`, {
          method: "POST",
          headers: question.submissionType === "solution_required"
            ? undefined
            : { "Content-Type": "application/json" },
          body: requestBody,
          signal: controller.signal,
        })
      } finally {
        clearTimeout(timeout)
      }
      const data = await response.json()
      if (response.status === 401) {
        const returnTo = `${window.location.pathname}${window.location.search}`
        router.push(`/login?callbackUrl=${encodeURIComponent(returnTo)}`)
        return
      }
      if (!response.ok) {
        if (
          typeof data === "object" &&
          data !== null &&
          (data.submissionRecorded === true || response.status >= 500)
        ) {
          if (submissionRequestId && await recoverAnswer(submissionRequestId)) return
          setFeedback((current) => ({
            ...current,
            [question.id]: {
              kind: "success",
              text: "Cavabınız yoxlanılır...",
            },
          }))
          router.refresh()
          return
        }
        shouldRecoverAfterError = false
        throw new Error(data.error || "Cavabı göndərmək olmadı.")
      }
      if (submissionRequestId && !data.isPractice) {
        submissionRequestIdsRef.current.delete(question.id)
      }
      setAnswers((current) => {
        const next = { ...current }
        delete next[question.id]
        return next
      })
      setSelectedChoices((current) => {
        const next = { ...current }
        delete next[question.id]
        return next
      })
      if (question.submissionType === "solution_required") {
        setContest((current) => ({
          ...current,
          questions: current.questions.map((item) =>
            item.id === question.id
              ? {
                  ...item,
                  solved: item.solved || item.submissionIsCorrect === true,
                  submissionStatus: "submitted",
                  submissionIsPractice: Boolean(data.isPractice),
                }
              : item,
          ),
        }))
        setQuestionSolutionFiles(question.id, [])
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: "success",
            text: data.isPractice
              ? "Məşq həlli yadda saxlanıldı; kontest nəticəsinə təsir etmir."
              : "Həlliniz göndərildi və qiymətləndirmə gözləyir.",
          },
        }))
        router.refresh()
        return
      }
      if (
        !data.isPractice &&
        (!Number.isInteger(data.writtenCount) || data.writtenCount < 0)
      ) {
        throw new Error("Kontest sualının yazı statistikasını oxumaq olmadı.")
      }
      if (
        !data.isPractice &&
        (!Number.isSafeInteger(data.questionPointsAwarded) ||
          data.questionPointsAwarded < 0 ||
          data.questionPointsAwarded > question.points ||
          !Number.isSafeInteger(data.penaltyPoints) ||
          data.penaltyPoints > 0)
      ) {
        throw new Error("Kontest CP nəticəsini düzgün oxumaq olmadı.")
      }
      if (data.isCorrect && !data.isPractice) {
        setContest((current) => {
          const previousQuestion = current.questions.find((item) => item.id === question.id)
          const previousQuestionScore = previousQuestion
            ? previousQuestion.submissionPoints + previousQuestion.submissionPenaltyPoints
            : 0
          const nextQuestionScore = data.questionPointsAwarded + data.penaltyPoints
          return {
            ...current,
            questions: current.questions.map((item) =>
              item.id === question.id
                ? {
                    ...item,
                    solved: true,
                    correctCount: item.correctCount + (item.solved ? 0 : 1),
                    writtenCount: data.writtenCount,
                    xpAwarded: data.xpAwarded,
                    submissionPoints: data.questionPointsAwarded,
                    submissionPenaltyPoints: data.penaltyPoints,
                    submissionIsCorrect: true,
                    submissionIsPractice: false,
                    submissionStatus: "evaluated",
                    solvedPercent: data.solvedPercent,
                  }
                : item,
            ),
            currentScore: updateContestAttemptScoreAfterQuestionChange(
              current.currentScore,
              previousQuestionScore,
              nextQuestionScore,
            ),
          }
        })
        setFeedback((current) => {
          const next = { ...current }
          delete next[question.id]
          return next
        })
      } else if (data.isPractice) {
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: data.isCorrect ? "success" : "error",
            text: data.isCorrect
              ? "Məşq cavabı düzgündür, amma kontest balına daxil deyil (+0 CP)."
              : "Məşq cavabı yanlışdır və kontest balına daxil deyil (+0 CP). Yenidən cəhd edin.",
          },
        }))
      } else {
        setContest((current) => {
          const previousQuestion = current.questions.find((item) => item.id === question.id)
          const previousQuestionScore = previousQuestion
            ? previousQuestion.submissionPoints + previousQuestion.submissionPenaltyPoints
            : 0
          const nextQuestionScore = data.penaltyPoints
          return {
            ...current,
            questions: current.questions.map((item) =>
              item.id === question.id
                ? {
                    ...item,
                    solved: false,
                    writtenCount: data.writtenCount,
                    submissionPoints: 0,
                    submissionPenaltyPoints: data.penaltyPoints,
                    submissionStatus: "evaluated",
                    submissionIsCorrect: false,
                    submissionIsPractice: false,
                  }
                : item,
            ),
            currentScore: updateContestAttemptScoreAfterQuestionChange(
              current.currentScore,
              previousQuestionScore,
              nextQuestionScore,
            ),
          }
        })
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: "error",
            text: "Bu cavab düzgün deyil. Kontest balınızdan 100 CP çıxıldı. Yenidən cəhd edin.",
          },
        }))
      }
      if (!data.isPractice) router.refresh()
    } catch (reason) {
      if (
        shouldRecoverAfterError &&
        question.submissionType !== "solution_required" &&
        submissionRequestId
      ) {
        if (await recoverAnswer(submissionRequestId)) return
        setFeedback((current) => ({
          ...current,
          [question.id]: {
            kind: "success",
            text: "Cavabınız yoxlanılır...",
          },
        }))
        return
      }
      setFeedback((current) => ({
        ...current,
        [question.id]: {
          kind: "error",
          text: reason instanceof Error ? reason.message : "Cavabı göndərmək olmadı.",
        },
      }))
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="mx-auto max-w-7xl space-y-6 bg-surface-reading px-4 py-6 sm:px-6 lg:px-8">
      <Link
        href="/contests"
        className="inline-flex items-center gap-2 text-sm font-medium text-accent hover:underline"
      >
        ← Bütün kontestlər
      </Link>

      <header className="border-b border-border pb-5">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <ContestLogo className="h-14 w-14" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Fizika kontesti
              </p>
              {selectedQuestion ? (
                <p className="mt-1 break-words text-lg font-semibold tracking-tight text-foreground">
                  {contest.title}
                </p>
              ) : (
                <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                  {contest.title}
                </h1>
              )}
              {!selectedQuestion && contest.description && (
                <p className="mt-2 max-w-4xl whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {contest.description}
                </p>
              )}
              <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="border border-input px-2 py-0.5 font-medium text-foreground">
                    {contestStatus}
                  </dd>
                </div>
                {!selectedQuestion && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">İştirakçılar</dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {contest.participantCount}
                    </dd>
                  </div>
                )}
                {!selectedQuestion && contest.enrolled && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">Cari xal</dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {Math.max(0, contest.currentScore)} CP
                    </dd>
                  </div>
                )}
                {!selectedQuestion && contestDuration && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">Müddət</dt>
                    <dd className="font-medium text-foreground">{contestDuration}</dd>
                  </div>
                )}
                {!selectedQuestion && contest.startsAt && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">Başlanğıc</dt>
                    <dd className="font-medium text-foreground">
                      <time dateTime={contest.startsAt}>{formatContestDate(contest.startsAt)}</time>
                    </dd>
                  </div>
                )}
                {!selectedQuestion && contest.endsAt && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">Son</dt>
                    <dd className="font-medium text-foreground">
                      <time dateTime={contest.endsAt}>{formatContestDate(contest.endsAt)}</time>
                    </dd>
                  </div>
                )}
                {contest.enrolled && (
                  <div className="flex items-center gap-2">
                    <dt className="text-muted-foreground">İştirak</dt>
                    <dd className="font-medium text-success">Qoşulmusunuz</dd>
                  </div>
                )}
              </dl>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {timeRemaining && !finished && (
              <div className="flex items-center gap-2 border border-border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{timeRemaining.label}:</span>
                <span className="font-mono tabular-nums">
                  {String(timeRemaining.hours).padStart(2, "0")}:{String(timeRemaining.minutes).padStart(2, "0")}:{String(timeRemaining.seconds).padStart(2, "0")}
                </span>
              </div>
            )}
            {!contest.enrolled && contest.canEnroll && (
              <button
                type="button"
                disabled={busy === "enroll"}
                onClick={enroll}
                className="border border-input px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted disabled:opacity-50"
              >
                {busy === "enroll" ? "Qoşulursunuz…" : "Kontestə qoşul"}
              </button>
            )}
            {!contest.isSignedIn && (
              <Link
                href={`/login?callbackUrl=${encodeURIComponent(`/contests/${contest.id}`)}`}
                className="border border-input px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-muted"
              >
                Daxil ol və qoşul
              </Link>
            )}
            {contest.isSignedIn && !contest.canEnroll && (
              <span className="text-xs text-muted-foreground">Admin baxışı</span>
            )}
          </div>
        </div>

        {timeRemaining?.finished && (
          <p className="mt-4 border border-border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
            Kontestin cavab qəbulu başa çatıb.
          </p>
        )}
        {timeRemaining?.notStarted && contest.isSignedIn && (
          <p className="mt-4 border border-border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
            Cavab göndərmək kontest başlayanda açılacaq.
          </p>
        )}
        {pageError && (
          <p role="alert" className="mt-4 border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {pageError}
          </p>
        )}
      </header>

      <nav
        aria-label="Kontest naviqasiyası"
        className="flex flex-wrap items-center gap-1 border-b border-border text-sm"
      >
        <Link
          href={`/contests/${encodeURIComponent(contest.id)}`}
          aria-current={!selectedQuestion ? "page" : undefined}
          className={`border-b-2 px-3 py-2 ${
            !selectedQuestion
              ? "border-accent font-semibold text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          Ümumi baxış
        </Link>
        <Link
          href={`/contests/${encodeURIComponent(contest.id)}#contest-problems`}
          className="border-b-2 border-transparent px-3 py-2 text-muted-foreground hover:text-foreground"
        >
          Məsələlər
        </Link>
        {resultsAvailable && (
          <Link
            href={`/contests/${encodeURIComponent(contest.id)}/standings`}
            className="border-b-2 border-transparent px-3 py-2 text-muted-foreground hover:text-foreground"
          >
            Nəticələr
          </Link>
        )}
        {selectedQuestion && (
          <span className="border-b-2 border-accent px-3 py-2 font-semibold text-foreground">
            {selectedQuestion.title}
          </span>
        )}
      </nav>

      {!selectedQuestion &&
        resultsAvailable &&
        contest.enrolled &&
        contest.canEnroll &&
        (contest.finalizedAt || finished) && (
        <section
          aria-label="Kontestin yekun nəticəsi"
          className="border-y border-border py-4"
        >
          <h2 className="text-base font-semibold text-foreground">
            {contest.finalizedAt ? "Yekun nəticəniz" : "Kontest nəticəsi"}
          </h2>
          {contest.finalizedAt && contest.myResult ? (
            <div className="mt-3 flex flex-wrap gap-x-8 gap-y-3">
              <div>
                <p className="text-xs text-muted-foreground">Xal</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                  {contest.myResult.finalPoints} / {contest.myResult.maxPoints}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Yekun yer</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">#{contest.myResult.finalRank}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">XP</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">+{contest.myResult.xpAwarded}</p>
              </div>
              <p className="max-w-2xl self-end pb-0.5 text-sm text-muted-foreground">
                {contest.myResult.ratingDivision && contest.myResult.ratingAfter !== null
                  ? `${contest.myResult.ratingDivision === "JUNIOR" ? "Junior" : "Senior"} reytinqi: ${contest.myResult.ratingBefore} ${contest.myResult.ratingChange >= 0 ? "+" : ""}${contest.myResult.ratingChange} → ${contest.myResult.ratingAfter}`
                  : "Bu kontestdə reytinqiniz hesablanmadı."}
              </p>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {contest.finalizationStatus === "AWAITING_EVALUATION" ||
              contest.pendingEvaluationCount > 0
                ? "Kontest bitib, lakin həllərinizdən bəziləri hələ qiymətləndirilməyib. Yekun CP, XP və reytinq qiymətləndirmə tamamlandıqdan sonra hesablanacaq."
                : contest.finalizationStatus === "FAILED"
                  ? "Kontestin nəticələrinin hesablanması uğursuz oldu. Administrator problemi araşdırıb yenidən cəhd etməlidir."
                  : contest.finalizedAt
                    ? "Yekun nəticəniz tapılmadı. Administratorla əlaqə saxlayın."
                    : "Kontest bitib; yekun CP, XP və reytinqin hesablanması gözlənilir."}
            </p>
          )}
        </section>
      )}

      {!selectedQuestion && (
        <section
          id="contest-problems"
          aria-labelledby="contest-problems-heading"
          className="overflow-hidden border-y border-border bg-background"
        >
          <div className="border-b border-border py-3">
            <h2
              id="contest-problems-heading"
              className="text-base font-semibold text-foreground"
            >
              Məsələlər
            </h2>
          </div>
          {contest.questions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead className="bg-surface-muted text-xs text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">№</th>
                    <th className="px-4 py-3 font-medium">Məsələ</th>
                    <th className="px-4 py-3 font-medium">Çətinlik</th>
                    <th className="px-4 py-3 text-right font-medium">
                      {finished ? "Yekun CP" : "Növbəti yazan üçün"}
                    </th>
                    <th className="px-4 py-3 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {contest.questions.map((question, index) => {
                    const isPending =
                      !question.submissionIsPractice &&
                      (question.submissionStatus === "submitted" ||
                        question.submissionStatus === "under_review")
                    const isAccepted =
                      question.solved || question.submissionIsCorrect === true
                    const isManualEvaluated =
                      question.submissionType === "solution_required" &&
                      question.submissionStatus === "evaluated"
                    const isManualPartial =
                      isManualEvaluated &&
                      question.submissionPoints > 0 &&
                      question.submissionPoints < question.points
                    const isIncorrect =
                      question.submissionStatus === "rejected" ||
                      (!isManualEvaluated &&
                        question.submissionStatus === "evaluated" &&
                        question.submissionIsCorrect === false)
                    const status = isAccepted
                      ? "Qəbul edildi"
                      : isPending
                        ? "Qiymətləndirilir"
                        : question.submissionType === "solution_required" &&
                            question.submissionStatus === "rejected"
                          ? "Həll rədd edildi"
                          : isIncorrect
                            ? "Cəhd edilib"
                            : question.submissionIsPractice
                              ? "Məşq"
                              : isManualPartial
                                ? `Qismən · ${question.submissionPoints} CP`
                                : isManualEvaluated
                                  ? `Qiymətləndirildi · ${question.submissionPoints} CP`
                                  : "Həll edilməyib"
                    return (
                      <tr
                        key={question.id}
                        className="border-t border-border hover:bg-surface-muted/60"
                      >
                        <td className="px-4 py-3 font-semibold text-muted-foreground">
                          {getQuestionLabel(index)}
                        </td>
                        <td className="px-4 py-3">
                          <Link
                            href={questionHref(question.id)}
                            className="font-medium text-foreground hover:text-accent hover:underline"
                          >
                            {question.title}
                          </Link>
                        </td>
                        <td className="px-4 py-3 capitalize text-muted-foreground">
                          {getDifficultyLabel(question.difficulty)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {getLiveQuestionPoints(question)} CP
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span
                            className={
                              isAccepted
                                ? "font-medium text-success"
                                : isPending
                                  ? "font-medium text-warning"
                                  : isIncorrect
                                    ? "font-medium text-destructive"
                                    : "text-muted-foreground"
                            }
                          >
                            {status}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              Bu kontestdə məsələ yoxdur.
            </p>
          )}
        </section>
      )}

      {selectedQuestion && (
        <nav aria-label="Məsələ seçimi" className="flex flex-wrap gap-2">
          {contest.questions.map((question, index) => {
            const isPending =
              !question.submissionIsPractice &&
              (question.submissionStatus === "submitted" ||
                question.submissionStatus === "under_review")
            const isAccepted =
              question.solved || question.submissionIsCorrect === true
            const isIncorrect =
              question.submissionStatus === "rejected" ||
              (question.submissionStatus === "evaluated" &&
                question.submissionIsCorrect === false)
            const questionStatus = isAccepted
              ? "qəbul edildi"
              : isPending
                ? "qiymətləndirilir"
                : question.submissionType === "solution_required" &&
                    question.submissionStatus === "rejected"
                  ? "həll rədd edildi"
                  : isIncorrect
                    ? "cəhd edilib"
                    : question.submissionIsPractice
                      ? "məşq"
                      : "həll edilməyib"
            return (
              <Link
                key={question.id}
                href={questionHref(question.id)}
                aria-current={
                  question.id === selectedQuestion.id ? "page" : undefined
                }
                aria-label={`Məsələ ${getQuestionLabel(index)}: ${questionStatus}`}
                className={`min-w-10 rounded-md border px-3 py-2 text-center text-sm font-semibold ${
                  question.id === selectedQuestion.id
                    ? "border-accent bg-accent !text-white"
                    : isAccepted
                      ? "border-success/30 bg-surface-success text-success"
                      : isPending
                        ? "border-warning/30 bg-surface-muted text-foreground"
                        : isIncorrect
                          ? "border-destructive/30 bg-destructive/5 text-destructive"
                          : "border-border text-muted-foreground hover:bg-surface-muted"
                }`}
              >
                {getQuestionLabel(index)}
              </Link>
            )
          })}
        </nav>
      )}

      {selectedQuestion && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/contests/${encodeURIComponent(contest.id)}`}
            className="text-sm font-medium text-accent hover:underline"
          >
            ← Kontest icmalı
          </Link>
          <div className="flex gap-2">
            {contest.questions.findIndex(
              (question) => question.id === selectedQuestion.id,
            ) > 0 && (
              <Link
                href={questionHref(
                  contest.questions[
                    contest.questions.findIndex(
                      (question) => question.id === selectedQuestion.id,
                    ) - 1
                  ].id,
                )}
                className="rounded-md border border-input px-3 py-2 text-sm hover:bg-surface-muted"
              >
                ← Əvvəlki məsələ
              </Link>
            )}
            {contest.questions.findIndex(
              (question) => question.id === selectedQuestion.id,
            ) <
              contest.questions.length - 1 && (
              <Link
                href={questionHref(
                  contest.questions[
                    contest.questions.findIndex(
                      (question) => question.id === selectedQuestion.id,
                    ) + 1
                  ].id,
                )}
                className="rounded-md border border-input px-3 py-2 text-sm hover:bg-surface-muted"
              >
                Növbəti məsələ →
              </Link>
            )}
          </div>
        </div>
      )}

      {selectedQuestion ? (
        <div className="space-y-5">
          {[selectedQuestion].map((question) => {
            const index = contest.questions.findIndex(
              (item) => item.id === question.id,
            )
            const result = feedback[question.id]
            const isSolved = question.solved || question.submissionIsCorrect === true
            const submissionLocked =
              (!isPracticeMode &&
                question.submissionType === "solution_required" &&
                !question.submissionIsPractice &&
                (question.submissionStatus === "submitted" ||
                  question.submissionStatus === "under_review"))
            const isManualEvaluated =
              question.submissionType === "solution_required" &&
              question.submissionStatus === "evaluated"
            const isManualPartial =
              isManualEvaluated &&
              question.submissionPoints > 0 &&
              question.submissionPoints < question.points
            const submissionStatusLabel = isSolved
              ? "Həll edilib"
              : question.submissionIsPractice &&
                  question.submissionIsCorrect === false
                ? "Məşq · Cəhd edilib"
                : question.submissionIsPractice
                ? "Məşq kimi saxlanıldı"
              : question.submissionStatus === "submitted" ||
                  question.submissionStatus === "under_review"
                ? "Qiymətləndirilir"
                : question.submissionStatus === "rejected"
                  ? "Rədd edildi"
                  : isManualPartial
                    ? `Qismən qiymətləndirildi · ${question.submissionPoints} CP`
                    : isManualEvaluated
                      ? `Qiymətləndirildi · ${question.submissionPoints} CP`
                  : question.submissionStatus === "evaluated" &&
                      question.submissionIsCorrect === false
                    ? "Cəhd edilib"
                    : null
            return (
              <ProblemDetailLayout
                key={question.id}
                eyebrow={`Kontest · Məsələ ${getQuestionLabel(index)}`}
                title={question.title}
                statement={question.statement}
                imageUrl={question.imageUrl}
                submissionTitle="Göndəriş"
                badges={
                  <>
                    {!finished && (
                      <span className="border border-accent/30 bg-accent/10 px-2 py-1 text-xs font-semibold text-accent">
                        Növbəti yazan üçün {getLiveQuestionPoints(question)} CP
                      </span>
                    )}
                    {question.difficulty && (
                      <span className="border border-input px-2 py-1 text-xs font-medium text-muted-foreground">
                        {getDifficultyLabel(question.difficulty)}
                      </span>
                    )}
                    {submissionStatusLabel && (
                      <span className="border border-input px-2 py-1 text-xs font-medium text-foreground">
                        {submissionStatusLabel}
                      </span>
                    )}
                  </>
                }
                metadata={[
                  ...(!finished
                    ? [
                        {
                          label: "Növbəti yazan üçün",
                          value: `${getLiveQuestionPoints(question)} CP`,
                        },
                        {
                          label: "Həll edənlər",
                          value: `${question.correctCount} / ${contest.participantCount}`,
                        },
                        { label: "Həll faizi", value: `${question.solvedPercent}%` },
                      ]
                    : []),
                  ...(submissionStatusLabel ? [{ label: "Göndəriş", value: submissionStatusLabel }] : []),
                ]}
              >
                <div className="space-y-4">

                  {canSubmit ? (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault()
                        void submitAnswer(question)
                      }}
                      className="space-y-3"
                    >
                      {question.submissionStatus === "evaluated" &&
                        question.submissionType !== "solution_required" &&
                        question.submissionIsCorrect === false && (
                          <p className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                            Əvvəlki cavab yanlışdır. Düzgün cavab tapılana qədər yenidən göndərə bilərsiniz.
                          </p>
                        )}
                      {(question.submissionType === "multiple_choice" ||
                        question.submissionType === "multiple_select") ? (
                        <fieldset disabled={Boolean(busy) || submissionLocked} className="space-y-2">
                          <legend className="block text-xs font-semibold text-muted-foreground">
                            {question.submissionType === "multiple_select"
                              ? "Bütün düzgün variantları seçin"
                              : "Bir cavab seçin"}
                          </legend>
                          {question.choices.map((choice) => (
                            <label key={choice.id} className="flex items-start gap-3 rounded-md border border-border p-3 text-sm">
                              <input
                                type={question.submissionType === "multiple_select" ? "checkbox" : "radio"}
                                name={`choice-${question.id}`}
                                checked={selectedChoices[question.id]?.includes(choice.id) ?? false}
                                disabled={Boolean(busy) || submissionLocked}
                                onChange={() => setSelectedChoices((current) => {
                                  const previous = current[question.id] ?? []
                                  const next = question.submissionType === "multiple_select"
                                    ? previous.includes(choice.id)
                                      ? previous.filter((id) => id !== choice.id)
                                      : [...previous, choice.id]
                                    : [choice.id]
                                  return { ...current, [question.id]: next }
                                })}
                                className="mt-0.5"
                              />
                              <MathText text={choice.text} />
                            </label>
                          ))}
                        </fieldset>
                      ) : question.submissionType === "solution_required" ? (
                        <div className="space-y-3">
                          <label
                            htmlFor={`images-${question.id}`}
                            className="block text-xs font-semibold text-muted-foreground"
                          >
                            Əl yazısı ilə həll şəkilləri ({question.requireSolutionImages ? "ən azı 1" : "istəyə bağlı"}, ən çox {question.maxSolutionImages})
                          </label>
                          <input
                            id={`images-${question.id}`}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple={question.maxSolutionImages > 1}
                            disabled={Boolean(busy) || submissionLocked}
                            onChange={(event) => {
                              const files = Array.from(event.target.files ?? [])
                              if (files.length > question.maxSolutionImages) {
                                setFeedback((current) => ({
                                  ...current,
                                  [question.id]: { kind: "error", text: `Ən çox ${question.maxSolutionImages} şəkil seçə bilərsiniz.` },
                                }))
                                event.target.value = ""
                                return
                              }
                              if (files.some((file) => file.size > question.maxSolutionImageBytes)) {
                                setFeedback((current) => ({
                                  ...current,
                                  [question.id]: { kind: "error", text: "Şəkillər icazə verilən fayl ölçüsünü aşır." },
                                }))
                                event.target.value = ""
                                return
                              }
                              setQuestionSolutionFiles(question.id, files)
                            }}
                            className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border file:border-input file:bg-surface file:px-3 file:py-2 file:text-sm"
                          />
                          <div className="flex flex-wrap gap-3">
                            {(solutionFiles[question.id] ?? []).map(({ file, previewUrl }, fileIndex) => (
                              <ImageFilePreview
                                key={`${file.name}-${file.lastModified}`}
                                file={file}
                                previewUrl={previewUrl}
                                onRemove={() => removeQuestionSolutionFile(question.id, fileIndex)}
                              />
                            ))}
                          </div>
                          <label htmlFor={`answer-${question.id}`} className="block text-xs font-semibold text-muted-foreground">
                            Son cavab (istəyə bağlı)
                          </label>
                          <textarea
                            id={`answer-${question.id}`}
                            value={answers[question.id] ?? ""}
                            onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                            rows={2}
                            maxLength={2000}
                            disabled={Boolean(busy) || submissionLocked}
                            placeholder="İstəyə bağlı yekun cavab"
                            className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm"
                          />
                        </div>
                      ) : (
                        <>
                          {question.submissionType === "math_expression" ? (
                            <div className="space-y-2">
                              <label
                                htmlFor={`answer-${question.id}`}
                                className="block text-xs font-semibold text-muted-foreground"
                              >
                                Riyazi cavabınız
                              </label>
                              <MathExpressionField
                                id={`answer-${question.id}`}
                                label="Riyazi cavabınız"
                                value={answers[question.id] ?? ""}
                                onChange={(value) =>
                                  setAnswers((current) => ({ ...current, [question.id]: value }))
                                }
                                disabled={Boolean(busy) || submissionLocked}
                              />
                            </div>
                          ) : (
                            <>
                              <label
                                htmlFor={`answer-${question.id}`}
                                className="block text-xs font-semibold text-muted-foreground"
                              >
                                Cavabınız
                              </label>
                              <textarea
                                id={`answer-${question.id}`}
                                value={answers[question.id] ?? ""}
                                onChange={(event) =>
                                  setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                                }
                                rows={3}
                                maxLength={2000}
                                disabled={Boolean(busy) || submissionLocked}
                                placeholder="Cavabınızı buraya yazın…"
                                className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </>
                          )}
                        </>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {(question.submissionType === "solution_required" ||
                          !isPracticeMode) && (
                          <p className="text-xs text-muted-foreground">
                            {question.submissionType === "solution_required"
                              ? "Şəkillər şəxsi saxlanılır və müəllim tərəfindən qiymətləndirilir."
                              : "Düzgün cavablar CP qazandırır; XP kontest yekunlaşanda hesablanır."}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={Boolean(busy) || submissionLocked}
                          className="border border-accent bg-accent px-4 py-2 text-sm font-semibold !text-white transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {busy === question.id ? "Yoxlanır…" : "Cavabı göndər"}
                        </button>
                      </div>
                      {result && (
                        <p
                          role="status"
                          className={`rounded-md border px-3 py-2 text-sm ${
                            result.kind === "success"
                              ? "border-success/20 bg-success/5 text-success"
                              : "border-destructive/20 bg-destructive/5 text-destructive"
                          }`}
                        >
                          {result.text}
                        </p>
                      )}
                      {submissionLocked && !isSolved && (
                        <p className="text-sm text-muted-foreground">
                          Həlliniz göndərilib və qiymətləndirmə gözləyir.
                        </p>
                      )}
                      {isSolved && (
                        <p
                          role="status"
                          className="flex items-center gap-2 border-t border-success/20 pt-3 text-sm font-medium text-success"
                        >
                          <span aria-hidden="true">✓</span>
                          Bu məsələni həll etmisiniz.
                          {!finished && !question.submissionIsPractice && (
                            <span className="font-normal text-muted-foreground">
                              Qazanc: +{question.submissionPoints} CP
                              {question.submissionPenaltyPoints < 0
                                ? ` · Cərimə: ${question.submissionPenaltyPoints} CP`
                                : ""}
                            </span>
                          )}
                        </p>
                      )}
                    </form>
                  ) : (
                    <div className="border border-border bg-surface-muted px-3 py-2 text-sm text-muted-foreground">
                      {!contest.isSignedIn
                        ? "Daxil olun və cavab yazın."
                        : timeRemaining?.notStarted
                          ? "Kontest başlayanda cavab göndərmək açılacaq."
                          : "Cavab göndərmək mümkün deyil."}
                    </div>
                  )}
                </div>
              </ProblemDetailLayout>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}

function ImageFilePreview({
  file,
  previewUrl,
  onRemove,
}: {
  file: File
  previewUrl: string
  onRemove: () => void
}) {
  return (
    <figure className="relative w-28">
      <Image
        src={previewUrl}
        alt={`Həll şəkli: ${file.name}`}
        width={112}
        height={96}
        unoptimized
        className="h-24 w-28 rounded border border-border object-cover"
      />
      <button
        type="button"
        onClick={onRemove}
        className="mt-1 text-xs text-destructive underline"
      >
        Sil
      </button>
    </figure>
  )
}
