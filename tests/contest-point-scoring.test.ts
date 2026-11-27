import { strict as assert } from "node:assert"
import {
  calculateAutomaticContestPoints,
  calculateContestAttemptPoints,
  calculateContestBasePoints,
  calculateContestAwardedPoints,
  calculateContestQuestionDisplayPoints,
  calculateContestQuestionAwardedPoints,
  calculateContestQuestionAwardedPointsForUser,
  calculateContestQuestionPenaltyPoints,
  calculateContestQuestionPoints,
  updateContestAttemptScoreAfterQuestionChange,
} from "../src/lib/contest-scoring"
import {
  areContestResultsAvailable,
  getContestSolvePercent,
  getEffectiveContestStatus,
} from "../src/lib/contests"

const cases: Array<{
  label: string
  initialPoints: number
  wrongAttempts: number
  solved: boolean
  expected: number
}> = [
  { label: "first-attempt solve keeps the configured CP", initialPoints: 100, wrongAttempts: 0, solved: true, expected: 100 },
  { label: "one wrong answer on a 100-CP question deducts 100 CP", initialPoints: 100, wrongAttempts: 1, solved: true, expected: 0 },
  { label: "one wrong answer deducts 100 CP", initialPoints: 500, wrongAttempts: 1, solved: true, expected: 400 },
  { label: "multiple wrong answers deduct 100 CP each", initialPoints: 500, wrongAttempts: 2, solved: true, expected: 300 },
  { label: "wrong answers immediately deduct CP below zero when needed", initialPoints: 500, wrongAttempts: 20, solved: true, expected: -1500 },
  { label: "unsolved problem", initialPoints: 500, wrongAttempts: 0, solved: false, expected: 0 },
  { label: "an unsolved question immediately deducts 100 CP", initialPoints: 100, wrongAttempts: 1, solved: false, expected: -100 },
]

for (const testCase of cases) {
  assert.equal(
    calculateAutomaticContestPoints(
      testCase.initialPoints,
      testCase.wrongAttempts,
      testCase.solved,
    ),
    testCase.expected,
    testCase.label,
  )
}

console.log(`Passed ${cases.length} automatic contest scoring checks.`)

const startsAt = "2026-11-25T10:00:00.000Z"
const endsAt = "2026-11-25T11:00:00.000Z"
assert.equal(
  areContestResultsAvailable(endsAt, null, Date.parse(endsAt) + 179_999),
  false,
  "results stay hidden during the three-minute delay",
)
assert.equal(
  areContestResultsAvailable(endsAt, null, Date.parse(endsAt) + 180_000),
  true,
  "results open exactly three minutes after the scheduled end",
)
assert.equal(
  areContestResultsAvailable(null, endsAt, Date.parse(endsAt) + 180_000),
  true,
  "finalization time is used only when there is no scheduled end",
)
assert.equal(
  getEffectiveContestStatus("PUBLISHED", startsAt, endsAt, Date.parse("2026-11-25T09:59:59.000Z")),
  "UPCOMING",
)
assert.equal(
  getEffectiveContestStatus("PUBLISHED", startsAt, endsAt, Date.parse(startsAt)),
  "RUNNING",
)
assert.equal(
  getEffectiveContestStatus("PUBLISHED", startsAt, endsAt, Date.parse(endsAt)),
  "FINISHED",
)
assert.equal(getEffectiveContestStatus("COMPLETED", startsAt, endsAt, Date.now()), "COMPLETED")
assert.equal(getEffectiveContestStatus("DRAFT", startsAt, endsAt, Date.now()), "DRAFT")

const submissionHistory = [
  {
    id: "00000000-0000-4000-8000-000000000004",
    question_id: "manual",
    status: "submitted",
    is_correct: false,
    points: 0,
    is_practice: false,
    submitted_at: "2026-11-25T10:05:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    question_id: "manual",
    status: "evaluated",
    is_correct: false,
    points: 65,
    is_practice: false,
    submitted_at: "2026-11-25T10:04:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    question_id: "manual",
    status: "evaluated",
    is_correct: false,
    points: 45,
    is_practice: false,
    submitted_at: "2026-11-25T10:03:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000001",
    question_id: "manual",
    status: "evaluated",
    is_correct: true,
    points: 100,
    is_practice: true,
    submitted_at: "2026-11-25T10:06:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000005",
    question_id: "automatic",
    status: "evaluated",
    is_correct: true,
    points: 420,
    is_practice: false,
    submitted_at: "2026-11-25T10:07:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000006",
    question_id: "automatic",
    status: "evaluated",
    is_correct: true,
    points: 450,
    is_practice: false,
    submitted_at: "2026-11-25T10:08:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000007",
    question_id: "automatic",
    status: "evaluated",
    is_correct: false,
    points: 0,
    is_practice: false,
    submitted_at: "2026-11-25T10:09:00.000Z",
  },
]

assert.equal(
  calculateContestQuestionPoints("manual", "solution_required", submissionHistory),
  65,
  "latest evaluated manual score remains effective while a newer submission is pending",
)
assert.equal(
  calculateContestAttemptPoints(
    [
      { question_id: "manual", submission_type: "solution_required", maximum_points: 100 },
      { question_id: "automatic", submission_type: "open_answer", maximum_points: 500 },
    ],
    submissionHistory,
  ),
  485,
  "automatic and manual awards are summed with stored final values",
)
assert.equal(
  calculateContestAttemptPoints(
    [{ question_id: "one-point", submission_type: "open_answer", maximum_points: 1 }],
    [
      {
        id: "00000000-0000-4000-8000-000000000014",
        question_id: "one-point",
        status: "evaluated",
        is_correct: true,
        points: 433,
        is_practice: false,
        submitted_at: "2026-11-25T10:15:00.000Z",
      },
    ],
  ),
  1,
  "legacy automatic awards are capped to the configured question maximum",
)
assert.equal(
  calculateContestAttemptPoints(
    [{ question_id: "hundred-point", submission_type: "open_answer", maximum_points: 100 }],
    [
      {
        id: "00000000-0000-4000-8000-000000000015",
        question_id: "hundred-point",
        status: "evaluated",
        is_correct: true,
        points: 448,
        is_practice: false,
        submitted_at: "2026-11-25T10:16:00.000Z",
      },
    ],
  ),
  100,
  "a legacy award cannot exceed a 100-CP question's configured maximum",
)
assert.equal(
  calculateContestAttemptPoints(
    [{ question_id: "penalized-hundred-point", submission_type: "open_answer", maximum_points: 100 }],
    [
      {
        id: "00000000-0000-4000-8000-000000000016",
        question_id: "penalized-hundred-point",
        status: "evaluated",
        is_correct: false,
        points: -100,
        is_practice: false,
        submitted_at: "2026-11-25T10:17:00.000Z",
      },
    ],
  ),
  -100,
  "a wrong answer immediately deducts 100 CP before the correct answer",
)
const wrongHundredPointSubmission = [{
  id: "00000000-0000-4000-8000-000000000019",
  question_id: "penalty-column",
  status: "evaluated",
  is_correct: false,
  points: 0,
  is_practice: false,
  submitted_at: "2026-11-25T10:17:30.000Z",
}]
assert.equal(
  calculateContestQuestionAwardedPoints(
    "penalty-column",
    "open_answer",
    wrongHundredPointSubmission,
    100,
  ),
  0,
  "wrong answers do not change the question's earned-CP column",
)
assert.equal(
  calculateContestQuestionPenaltyPoints(
    "penalty-column",
    "open_answer",
    wrongHundredPointSubmission,
  ),
  -100,
  "wrong-answer deductions are reported separately",
)
const correctAfterWrongSubmissions = [
  {
    id: "00000000-0000-4000-8000-000000000017",
    question_id: "correct-after-wrong",
    status: "evaluated",
    is_correct: false,
    points: 0,
    wrong_attempts: 0,
    is_practice: false,
    submitted_at: "2026-11-25T10:18:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000018",
    question_id: "correct-after-wrong",
    status: "evaluated",
    is_correct: true,
    points: 448,
    wrong_attempts: 1,
    is_practice: false,
    submitted_at: "2026-11-25T10:19:00.000Z",
  },
]
assert.equal(
  calculateContestQuestionAwardedPoints(
    "correct-after-wrong",
    "open_answer",
    correctAfterWrongSubmissions,
    100,
  ),
  100,
  "question column keeps earned CP separate from the deduction",
)
assert.equal(
  calculateContestQuestionPoints(
    "correct-after-wrong",
    "open_answer",
    correctAfterWrongSubmissions,
    100,
  ),
  0,
  "the wrong-answer deduction remains after the correct answer",
)
const reducedCorrectAfterWrong = [{
  id: "00000000-0000-4000-8000-000000000021",
  question_id: "reduced-correct-after-wrong",
  status: "evaluated",
  is_correct: true,
  points: 83,
  wrong_attempts: 1,
  is_practice: false,
  submitted_at: "2026-11-25T10:19:30.000Z",
}]
assert.equal(
  calculateContestQuestionAwardedPoints(
    "reduced-correct-after-wrong",
    "open_answer",
    reducedCorrectAfterWrong,
    200,
  ),
  183,
  "a later writer receives the reduced CP award even after an earlier wrong attempt",
)
const correctAfterWrongByRank = [
  {
    id: "first-correct",
    user_id: "first-user",
    question_id: "ranked-question",
    status: "evaluated",
    is_correct: true,
    points: 100,
    is_practice: false,
    submitted_at: "2026-11-25T10:00:00.000Z",
  },
  {
    id: "second-wrong",
    user_id: "second-user",
    question_id: "ranked-question",
    status: "evaluated",
    is_correct: false,
    points: 0,
    is_practice: false,
    submitted_at: "2026-11-25T10:01:00.000Z",
  },
  {
    id: "second-correct",
    user_id: "second-user",
    question_id: "ranked-question",
    status: "evaluated",
    is_correct: true,
    points: 42,
    wrong_attempts: 1,
    is_practice: false,
    submitted_at: "2026-11-25T10:02:00.000Z",
  },
]
assert.equal(
  calculateContestQuestionAwardedPointsForUser(
    "first-user",
    "ranked-question",
    "open_answer",
    correctAfterWrongByRank,
    2,
    100,
  ),
  100,
  "the first correct solver keeps full CP",
)
assert.equal(
  calculateContestQuestionAwardedPointsForUser(
    "second-user",
    "ranked-question",
    "open_answer",
    correctAfterWrongByRank,
    2,
    100,
  ),
  92,
  "a correct retry keeps its second-solver award even when the stored net points are 42",
)
assert.equal(
  calculateContestAttemptPoints(
    [{ question_id: "ranked-question", submission_type: "open_answer", maximum_points: 100 }],
    correctAfterWrongByRank.filter((submission) => submission.user_id === "second-user"),
    new Map([["ranked-question", 92]]),
  ),
  -8,
  "the second solver's 92-CP award stays distinct from the 100-CP wrong-answer penalty",
)
assert.equal(
  calculateContestQuestionPoints(
    "reduced-correct-after-wrong",
    "open_answer",
    reducedCorrectAfterWrong,
    200,
  ),
  83,
  "the stored net award already includes the wrong-answer deduction",
)
assert.equal(
  calculateContestQuestionPenaltyPoints(
    "correct-after-wrong",
    "open_answer",
    correctAfterWrongSubmissions,
  ),
  -100,
  "wrong-answer metadata preserves the penalty after solving",
)
const overwrittenWrongSubmission = [{
  id: "00000000-0000-4000-8000-000000000020",
  question_id: "overwritten-wrong",
  status: "evaluated",
  is_correct: true,
  points: 60,
  wrong_attempts: 1,
  is_practice: false,
  submitted_at: "2026-11-25T10:20:00.000Z",
}]
assert.equal(
  calculateContestQuestionAwardedPoints(
    "overwritten-wrong",
    "open_answer",
    overwrittenWrongSubmission,
    200,
  ),
  160,
  "an accepted row recovers the earned points after an earlier wrong row was replaced",
)
assert.equal(
  calculateContestQuestionPenaltyPoints(
    "overwritten-wrong",
    "open_answer",
    overwrittenWrongSubmission,
  ),
  -100,
  "an accepted row retains the wrong-answer deduction when its earlier row was replaced",
)
assert.equal(
  calculateContestQuestionPoints(
    "overwritten-wrong",
    "open_answer",
    overwrittenWrongSubmission,
    200,
  ),
  60,
  "separating the penalty does not change the net CP",
)
console.log("Passed contest attempt score-selection checks.")

const reEvaluatedManualAttempts = [
  {
    id: "00000000-0000-4000-8000-000000000008",
    question_id: "manual-reevaluation",
    status: "evaluated",
    is_correct: false,
    points: 300,
    is_practice: false,
    submitted_at: "2026-11-25T10:10:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000009",
    question_id: "manual-reevaluation",
    status: "evaluated",
    is_correct: false,
    points: 400,
    is_practice: false,
    submitted_at: "2026-11-25T10:11:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000010",
    question_id: "manual-reevaluation",
    status: "submitted",
    is_correct: false,
    points: 0,
    is_practice: false,
    submitted_at: "2026-11-25T10:12:00.000Z",
  },
]

assert.equal(
  calculateContestQuestionPoints(
    "manual-reevaluation",
    "solution_required",
    reEvaluatedManualAttempts,
  ),
  400,
  "manual attempts use the latest evaluated award instead of summing prior awards or pending work",
)
assert.equal(
  calculateContestQuestionPoints("manual-full", "solution_required", [
    {
      id: "00000000-0000-4000-8000-000000000012",
      question_id: "manual-full",
      status: "evaluated",
      is_correct: true,
      points: 500,
      is_practice: false,
      submitted_at: "2026-11-25T10:13:00.000Z",
    },
  ]),
  500,
  "full examiner-awarded points remain authoritative",
)
assert.equal(
  calculateContestQuestionPoints("manual-partial", "solution_required", [
    {
      id: "00000000-0000-4000-8000-000000000013",
      question_id: "manual-partial",
      status: "evaluated",
      is_correct: false,
      points: 380,
      is_practice: false,
      submitted_at: "2026-11-25T10:14:00.000Z",
      wrong_attempts: 5,
      time_taken_seconds: 9000,
    },
  ]),
  380,
  "manual partial scores are not reduced by elapsed time or wrong attempts",
)
assert.equal(
  calculateContestQuestionPoints("manual-zero", "solution_required", [
    {
      id: "00000000-0000-4000-8000-000000000011",
      question_id: "manual-zero",
      status: "evaluated",
      is_correct: false,
      points: 0,
      is_practice: false,
      submitted_at: "2026-11-25T10:13:00.000Z",
    },
  ]),
  0,
  "a zero-point manual evaluation remains zero",
)
assert.equal(
  calculateContestAttemptPoints(
    [
      { question_id: "automatic", submission_type: "open_answer", maximum_points: 500 },
      { question_id: "manual-reevaluation", submission_type: "solution_required" },
    ],
    [...submissionHistory, ...reEvaluatedManualAttempts],
  ),
  820,
  "automatic penalties combine with the latest manual award",
)

assert.equal(getContestSolvePercent(2, 1), 100, "solve percentages are capped at 100")
assert.equal(getContestSolvePercent(1, 0), 0, "empty contests have a zero solve percentage")
assert.equal(getContestSolvePercent(-1, 1), 0, "negative counts cannot produce negative percentages")

console.log("Passed manual evaluation replacement and contest-statistic checks.")

const baseCases = [
  [0, 500],
  [10, 492],
  [25, 479],
  [50, 458],
  [75, 438],
  [100, 417],
] as const
for (const [priorWriters, expected] of baseCases) {
  assert.equal(
    calculateContestBasePoints(500, priorWriters, 100),
    expected,
    `500 CP with ${priorWriters} of 100 prior writers`,
  )
}

assert.equal(calculateContestBasePoints(100, 0, 2), 100)
assert.equal(calculateContestBasePoints(100, 1, 2), 92)
assert.equal(calculateContestBasePoints(100, 2, 2), 83)
assert.equal(calculateContestBasePoints(100, 3, 2), 83)
assert.equal(calculateContestBasePoints(100, 1, 5), 97)
assert.equal(
  calculateContestQuestionDisplayPoints(100, 0, 2, null),
  100,
  "wrong-only submissions do not count as correct writers or reduce the next award",
)
assert.equal(
  calculateContestQuestionDisplayPoints(100, 1, 2, null),
  92,
  "one prior correct solver reduces the next award",
)
assert.equal(calculateContestQuestionDisplayPoints(100, 1, 5, 100), 100)
assert.equal(calculateContestQuestionDisplayPoints(100, 1, 5, null), 97)
assert.equal(calculateContestQuestionDisplayPoints(200, 1, 2, null), 183)
assert.equal(calculateContestBasePoints(1000, 10, 50), 967)
assert.equal(calculateContestBasePoints(1000, 25, 50), 917)
assert.equal(calculateContestBasePoints(1000, 50, 50), 833)
assert.equal(calculateContestAwardedPoints(100, 1, 2, 0), 92)
assert.equal(calculateContestAwardedPoints(100, 1, 2, 1), 0)
assert.equal(calculateContestAwardedPoints(200, 1, 2, 1), 83)
assert.equal(calculateContestAwardedPoints(100, 0, 5, 0), 100)
assert.equal(calculateContestAwardedPoints(500, 10, 100, 0), 492)
assert.equal(calculateContestAwardedPoints(500, 10, 100, 1), 392)
assert.equal(calculateContestAwardedPoints(500, 50, 100, 2), 258)
assert.equal(calculateContestAwardedPoints(500, 100, 100, 20), 0)
assert.equal(calculateContestBasePoints(500, 200, 100), 417)

assert.equal(
  updateContestAttemptScoreAfterQuestionChange(-100, -100, 0),
  0,
  "correcting after a wrong answer replaces the question's net score instead of adding it twice",
)

console.log("Passed first-solver display, one-sixth dynamic scoring, and retry score checks.")
