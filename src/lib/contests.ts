export function normalizeContestAnswer(value: string) {
  return value.normalize("NFC").trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ")
}

export function getEffectiveContestStatus(
  status: string | null,
  startsAt: string | null,
  endsAt: string | null,
  now: Date | number = Date.now(),
): string {
  if (status === "DRAFT" || status === "COMPLETED") return status

  const timestamp = typeof now === "number" ? now : now.getTime()
  const start = startsAt ? Date.parse(startsAt) : Number.NaN
  const end = endsAt ? Date.parse(endsAt) : Number.NaN
  if (Number.isFinite(start) && start > timestamp) return "UPCOMING"
  if (Number.isFinite(end) && end <= timestamp) return "FINISHED"
  return "RUNNING"
}

export function areContestResultsAvailable(
  endsAt: string | null,
  finalizedAt: string | null = null,
  now: Date | number = Date.now(),
): boolean {
  const endTime = endsAt ? Date.parse(endsAt) : Number.NaN
  const finalizedTime = finalizedAt ? Date.parse(finalizedAt) : Number.NaN
  const resultsBaseTime = Number.isFinite(endTime) ? endTime : finalizedTime
  const timestamp = typeof now === "number" ? now : now.getTime()
  return Number.isFinite(resultsBaseTime) &&
    Number.isFinite(timestamp) &&
    timestamp >= resultsBaseTime + 3 * 60 * 1000
}

function parseNumericAnswer(value: string): number | null {
  const normalized = value.trim().replace(/\s+/g, "").replace(",", ".")
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    return null
  }

  const numericValue = Number(normalized)
  return Number.isFinite(numericValue) ? numericValue : null
}

export function isContestAnswerCorrect(
  answer: string,
  acceptedAnswers: string,
  tolerance: number | null,
  questionType?: string | null,
  correctChoiceIds?: string[],
) {
  // Choice-based answers: compare selected choice IDs against correct choice IDs.
  if (
    (questionType === "multiple_choice" || questionType === "multiple_select") &&
    correctChoiceIds
  ) {
    const selectedIds = answer
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    if (selectedIds.length !== new Set(selectedIds).size) {
      return false
    }

    const correctSet = new Set(correctChoiceIds)
    const selectedSet = new Set(selectedIds)

    if (questionType === "multiple_choice") {
      return selectedIds.length === 1 && correctSet.has(selectedIds[0])
    }

    return (
      selectedIds.length === correctSet.size &&
      selectedSet.size === correctSet.size &&
      [...selectedSet].every((id) => correctSet.has(id))
    )
  }

  const submitted = normalizeContestAnswer(answer)
  const accepted = acceptedAnswers.split("\n").map(normalizeContestAnswer).filter(Boolean)
  if (accepted.includes(submitted)) return true

  const submittedNumber = parseNumericAnswer(submitted)
  if (submittedNumber === null) return false

  return accepted.some((value) => {
    const acceptedNumber = parseNumericAnswer(value)
    return acceptedNumber !== null && Math.abs(submittedNumber - acceptedNumber) <= (tolerance ?? 0)
  })
}

export function calculateContestXp(startingXp: number, solvedCount: number, participantCount: number) {
  if (participantCount < 1) return startingXp
  return Math.max(1, Math.round(startingXp * (participantCount - solvedCount) / participantCount))
}

export function getContestSolvePercent(solvedCount: number, participantCount: number) {
  if (
    !Number.isFinite(solvedCount) ||
    !Number.isFinite(participantCount) ||
    participantCount <= 0
  ) {
    return 0
  }
  return Math.max(0, Math.min(100, Math.round((solvedCount / participantCount) * 100)))
}
