export const PAST_PAPER_STAGES = ["Birinci tur", "Yarımfinal", "Final", "Qarışıq"] as const
export const PAST_PAPER_STAGE_SET = new Set<string>(PAST_PAPER_STAGES)
export const PAST_PAPER_MIXED_YEAR = "mixed"

export const PAST_PAPER_TYPES = [
  { value: "RFO", label: "RFO — Respublika Fənn Olimpiadası" },
  { value: "IPhO", label: "IPhO — International Physics Olympiad" },
  { value: "APhO", label: "APhO — Asian Physics Olympiad" },
  { value: "EuPhO", label: "EuPhO — European Physics Olympiad" },
  { value: "GPhO", label: "GPhO — German Physics Olympiad" },
  { value: "RMPh", label: "RMPh — Romanian Master of Physics" },
  { value: "IZhO", label: "IZhO — International Zhautykov Olympiad" },
  { value: "ISPhO", label: "ISPhO" },
  { value: "IYPT", label: "IYPT — International Young Physicists' Tournament" },
  { value: "OPhO", label: "OPhO" },
  { value: "INTERNATIONAL_SELECTION", label: "Beynəlxalq olimpiada seçməsi" },
] as const

export const PAST_PAPER_TYPE_VALUES = PAST_PAPER_TYPES.map(({ value }) => value)
export const PAST_PAPER_TYPE_SET = new Set<string>(PAST_PAPER_TYPE_VALUES)

export function getPastPaperYears(currentYear = new Date().getFullYear()): number[] {
  return Array.from({ length: currentYear - 1999 }, (_, index) => currentYear - index)
}

export function formatPastPaperYear(
  year: number | null | undefined,
  isMixedYear = false,
): string {
  if (isMixedYear) return "Qarışıq"
  return year ? `${year}-${year + 1}` : "-"
}
