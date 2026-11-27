import { strict as assert } from "node:assert"
import { sortContestQuestions } from "../src/lib/contest-question-order"

const sorted = sortContestQuestions([
  {
    question_id: "question-b",
    order: 1,
    submissionPoints: 0,
  },
  {
    question_id: "question-a",
    order: 0,
    submissionPoints: 100,
  },
])

assert.deepEqual(
  sorted.map(({ question_id, submissionPoints }) => [question_id, submissionPoints]),
  [
    ["question-a", 100],
    ["question-b", 0],
  ],
  "question order must remain stable without moving submission scores between questions",
)

assert.deepEqual(
  sortContestQuestions([
    { question_id: "question-b", order: 0 },
    { question_id: "question-a", order: 0 },
  ]).map(({ question_id }) => question_id),
  ["question-a", "question-b"],
  "duplicate order values must still produce a deterministic display",
)

console.log("Passed contest question ordering checks.")
