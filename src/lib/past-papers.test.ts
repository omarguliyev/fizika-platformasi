import assert from "node:assert/strict"
import test from "node:test"
import { formatPastPaperYear } from "./past-papers"

test("mixed past-paper years have a distinct label", () => {
  assert.equal(formatPastPaperYear(null, true), "Qarışıq")
})

test("numeric past-paper years retain academic-year formatting", () => {
  assert.equal(formatPastPaperYear(2025), "2025-2026")
})
