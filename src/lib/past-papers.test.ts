import assert from "node:assert/strict"
import test from "node:test"
import {
  formatPastPaperYear,
  PAST_PAPER_TYPE_SET,
  PAST_PAPER_TYPES,
} from "./past-papers"

test("mixed past-paper years have a distinct label", () => {
  assert.equal(formatPastPaperYear(null, true), "Qarışıq")
})

test("numeric past-paper years retain academic-year formatting", () => {
  assert.equal(formatPastPaperYear(2025), "2025-2026")
})

test("international olympiad selection is an available past-paper type", () => {
  assert.equal(PAST_PAPER_TYPE_SET.has("INTERNATIONAL_SELECTION"), true)
  assert.equal(
    PAST_PAPER_TYPES.find((type) => type.value === "INTERNATIONAL_SELECTION")?.label,
    "Beynəlxalq olimpiada seçməsi",
  )
})
