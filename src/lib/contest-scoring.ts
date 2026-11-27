export const CONTEST_WRONG_ANSWER_PENALTY = 100

export function calculateAutomaticContestPoints(
  initialPoints: number,
  wrongAttempts: number,
  solved: boolean,
): number {
  if (!Number.isInteger(initialPoints) || initialPoints < 0) {
    throw new RangeError("Initial contest points must be a non-negative integer.")
  }
  if (!Number.isInteger(wrongAttempts) || wrongAttempts < 0) {
    throw new RangeError("Wrong attempts must be a non-negative integer.")
  }
  return (solved ? initialPoints : 0) - CONTEST_WRONG_ANSWER_PENALTY * wrongAttempts
}

export function updateContestAttemptScoreAfterQuestionChange(
  currentScore: number,
  previousQuestionScore: number,
  nextQuestionScore: number,
): number {
  return currentScore + nextQuestionScore - previousQuestionScore
}

export function calculateContestBasePoints(
  initialPoints: number,
  priorCorrectWriters: number,
  participantCount: number,
): number {
  if (!Number.isInteger(initialPoints) || initialPoints <= 0) {
    throw new RangeError("Initial contest points must be a positive integer.")
  }
  if (!Number.isInteger(priorCorrectWriters) || priorCorrectWriters < 0) {
    throw new RangeError("Prior correct-writer count must be a non-negative integer.")
  }
  if (!Number.isInteger(participantCount) || participantCount < 0) {
    throw new RangeError("Participant count must be a non-negative integer.")
  }
  if (participantCount === 0) return initialPoints
  const boundedWriters = Math.min(priorCorrectWriters, participantCount)
  const current = Math.round(initialPoints * (1 - boundedWriters / (6 * participantCount)))
  return Math.min(initialPoints, current)
}

export function calculateContestAwardedPoints(
  initialPoints: number,
  priorCorrectWriters: number,
  participantCount: number,
  wrongAttempts: number,
): number {
  if (!Number.isInteger(wrongAttempts) || wrongAttempts < 0) {
    throw new RangeError("Wrong attempts must be a non-negative integer.")
  }
  const dynamicPoints = calculateContestBasePoints(
    initialPoints,
    priorCorrectWriters,
    participantCount,
  )
  return Math.max(0, dynamicPoints - CONTEST_WRONG_ANSWER_PENALTY * wrongAttempts)
}

export function calculateContestQuestionDisplayPoints(
  initialPoints: number,
  priorCorrectWriters: number,
  participantCount: number,
  awardedPoints: number | null,
): number {
  if (awardedPoints !== null) {
    return Math.max(0, Math.min(initialPoints, awardedPoints))
  }
  return calculateContestBasePoints(initialPoints, priorCorrectWriters, participantCount)
}

export type ContestSubmissionScore = {
  id: string
  question_id: string
  status: string
  is_correct: boolean
  points: number
  is_practice: boolean
  submitted_at: string
  request_id?: string | null
  wrong_attempts?: number
  time_taken_seconds?: number | null
}

export type ContestSubmissionScoreWithUser = ContestSubmissionScore & {
  user_id: string
}

function getEligibleSubmissions<T extends ContestSubmissionScore>(
  questionId: string,
  submissions: readonly T[],
): T[] {
  return submissions.filter(
    (submission) =>
      submission.question_id === questionId &&
      !submission.is_practice &&
      submission.status === "evaluated",
  )
}

function countWrongAttempts(eligible: readonly ContestSubmissionScore[]): number {
  const sorted = [...eligible].sort((left, right) =>
    left.submitted_at.localeCompare(right.submitted_at) || left.id.localeCompare(right.id),
  )
  const firstCorrectIndex = sorted.findIndex((submission) => submission.is_correct)
  const beforeAcceptance = firstCorrectIndex >= 0 ? sorted.slice(0, firstCorrectIndex) : sorted
  const wrongRequests = beforeAcceptance
    .filter((submission) => !submission.is_correct)
    .map((submission) => submission.request_id ?? submission.id)
  const visibleWrongAttempts = new Set(wrongRequests).size
  const recordedWrongAttempts = firstCorrectIndex >= 0
    ? Math.max(0, sorted[firstCorrectIndex].wrong_attempts ?? 0)
    : sorted.reduce(
        (maximum, submission) => Math.max(maximum, submission.wrong_attempts ?? 0),
        0,
      ) + (visibleWrongAttempts > 0 ? 1 : 0)
  return Math.max(visibleWrongAttempts, recordedWrongAttempts)
}

export function calculateContestQuestionAwardedPoints(
  questionId: string,
  submissionType: string,
  submissions: readonly ContestSubmissionScore[],
  maximumPoints?: number,
): number {
  const eligible = getEligibleSubmissions(questionId, submissions)
  if (submissionType === "solution_required") {
    const latestEvaluation = eligible.sort(
      (left, right) =>
        right.submitted_at.localeCompare(left.submitted_at) ||
        right.id.localeCompare(left.id),
    )[0]
    const points = latestEvaluation?.points ?? 0
    return maximumPoints === undefined
      ? points
      : Math.min(Math.max(0, maximumPoints), Math.max(0, points))
  }

  const correctSubmissions = eligible.filter((submission) => submission.is_correct)
  if (!correctSubmissions.length) return 0
  if (maximumPoints === undefined) {
    return Math.max(0, ...correctSubmissions.map((submission) => submission.points))
  }
  const firstCorrect = [...correctSubmissions].sort((left, right) =>
    left.submitted_at.localeCompare(right.submitted_at) || left.id.localeCompare(right.id),
  )[0]
  const earnedPoints =
    Math.max(0, firstCorrect.points) +
    CONTEST_WRONG_ANSWER_PENALTY * countWrongAttempts(eligible)
  return Math.max(
    0,
    Math.min(maximumPoints, earnedPoints),
  )
}

export function calculateContestQuestionAwardedPointsForUser(
  userId: string,
  questionId: string,
  submissionType: string,
  submissions: readonly ContestSubmissionScoreWithUser[],
  participantCount: number,
  maximumPoints: number,
): number {
  const participantSubmissions = submissions.filter(
    (submission) => submission.user_id === userId,
  )
  if (submissionType === "solution_required") {
    return calculateContestQuestionAwardedPoints(
      questionId,
      submissionType,
      participantSubmissions,
      maximumPoints,
    )
  }
  if (maximumPoints <= 0) return 0

  const firstCorrectSubmissionByUser = new Map<string, string>()
  for (const submission of getEligibleSubmissions(questionId, submissions)) {
    if (!submission.is_correct) continue
    const firstCorrectAt = firstCorrectSubmissionByUser.get(submission.user_id)
    if (firstCorrectAt === undefined || submission.submitted_at < firstCorrectAt) {
      firstCorrectSubmissionByUser.set(submission.user_id, submission.submitted_at)
    }
  }

  const userFirstCorrectAt = firstCorrectSubmissionByUser.get(userId)
  if (userFirstCorrectAt === undefined) return 0

  const priorCorrectWriters = [...firstCorrectSubmissionByUser.entries()].filter(
    ([writerId, firstCorrectAt]) =>
      writerId !== userId && firstCorrectAt < userFirstCorrectAt,
  ).length

  return calculateContestBasePoints(
    maximumPoints,
    priorCorrectWriters,
    participantCount,
  )
}

export function calculateContestQuestionPenaltyPoints(
  questionId: string,
  submissionType: string,
  submissions: readonly ContestSubmissionScore[],
): number {
  if (submissionType === "solution_required") return 0
  return -CONTEST_WRONG_ANSWER_PENALTY * countWrongAttempts(
    getEligibleSubmissions(questionId, submissions),
  )
}

export function calculateContestQuestionPoints(
  questionId: string,
  submissionType: string,
  submissions: readonly ContestSubmissionScore[],
  maximumPoints?: number,
): number {
  const awardedPoints = calculateContestQuestionAwardedPoints(
    questionId,
    submissionType,
    submissions,
    maximumPoints,
  )
  return awardedPoints + calculateContestQuestionPenaltyPoints(
    questionId,
    submissionType,
    submissions,
  )
}

export function calculateContestAttemptPoints(
  questions: readonly {
    question_id: string
    submission_type: string
    maximum_points?: number
  }[],
  submissions: readonly ContestSubmissionScore[],
  awardedPointsByQuestion?: ReadonlyMap<string, number>,
): number {
  return questions.reduce((total, question) => {
    const awardedPoints = awardedPointsByQuestion?.get(question.question_id) ??
      calculateContestQuestionAwardedPoints(
        question.question_id,
        question.submission_type,
        submissions,
        question.maximum_points,
      )
    return total + awardedPoints + calculateContestQuestionPenaltyPoints(
      question.question_id,
      question.submission_type,
      submissions,
    )
  }, 0)
}
