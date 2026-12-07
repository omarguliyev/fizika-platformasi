import assert from "node:assert/strict"
import test from "node:test"
import {
  isMathExpressionCorrect,
  isMathExpressionValid,
} from "./math-expression-grading"

test("symbolic grading accepts algebraically equivalent expressions", () => {
  assert.equal(isMathExpressionCorrect("(x+1)^2", "x^2+2x+1", "symbolic", null), true)
  assert.equal(isMathExpressionCorrect(String.raw`\frac{1}{2}`, "0.5", "symbolic", null), true)
})

test("numeric grading applies the configured tolerance", () => {
  assert.equal(isMathExpressionCorrect("3.141", String.raw`\pi`, "numeric", 0.002), true)
  assert.equal(isMathExpressionCorrect("3.141", String.raw`\pi`, "numeric", 0.0001), false)
  assert.equal(isMathExpressionCorrect("x", "2", "numeric", 1), false)
})

test("unsupported and malformed expressions are rejected", () => {
  assert.equal(isMathExpressionValid(String.raw`\text{answer}`), false)
  assert.equal(isMathExpressionValid(String.raw`\frac{1}{`), false)
  assert.equal(isMathExpressionCorrect("x", "x", "symbolic", null), true)
})
