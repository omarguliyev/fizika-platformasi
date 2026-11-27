const strictAssert = require("node:assert/strict")
const { isContestAnswerCorrect } = require("../src/lib/contests")

const tests = [
  {
    name: "multiple_select rejects duplicate selections",
    expected: false,
    input: isContestAnswerCorrect("a,a,b", "a\nb", 0, "multiple_select", ["a", "b"]),
  },
  {
    name: "multiple_select accepts exact correct selection",
    expected: true,
    input: isContestAnswerCorrect("a,b", "a\nb", 0, "multiple_select", ["a", "b"]),
  },
  {
    name: "numeric values with equivalent decimals match within tolerance",
    expected: true,
    input: isContestAnswerCorrect("20.00", "20\n20.0", 0.01, "open_answer"),
  },
  {
    name: "numeric values with invalid format are rejected",
    expected: false,
    input: isContestAnswerCorrect("20,5,0", "20", 0, "open_answer"),
  },
]

for (const test of tests) {
  strictAssert.equal(test.input, test.expected, test.name)
}

console.log(`Passed ${tests.length} contest grading checks.`)
