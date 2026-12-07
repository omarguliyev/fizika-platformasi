import assert from "node:assert/strict"
import test from "node:test"
import {
  encodeMathText,
  mathExpressionToPlainText,
  parseMathText,
  plainTextToMathExpression,
} from "./math-text"

test("math choices round-trip their inline delimiter and expression", () => {
  const value = encodeMathText(String.raw`\sqrt{x^2}`)

  assert.deepEqual(parseMathText(value), {
    type: "math",
    expression: String.raw`\sqrt{x^2}`,
  })
})

test("plain text choices remain plain and can be safely moved into math mode", () => {
  const expression = plainTextToMathExpression("Option A_1")

  assert.equal(mathExpressionToPlainText(expression), "Option A_1")
  assert.deepEqual(parseMathText("Option A_1"), {
    type: "text",
    value: "Option A_1",
  })
})