const azerbaijaniMonths = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyn",
  "iyl",
  "avq",
  "sen",
  "okt",
  "noy",
  "dek",
]

const bakuDateFormatter = new Intl.DateTimeFormat("en-GB-u-nu-latn", {
  timeZone: "Asia/Baku",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

function getParts(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = bakuDateFormatter.formatToParts(date)
  return {
    day: parts.find((part) => part.type === "day")?.value ?? "",
    month: parts.find((part) => part.type === "month")?.value ?? "",
    year: parts.find((part) => part.type === "year")?.value ?? "",
    hour: parts.find((part) => part.type === "hour")?.value ?? "",
    minute: parts.find((part) => part.type === "minute")?.value ?? "",
  }
}

export function formatAzerbaijaniDate(value: string): string {
  const parts = getParts(value)
  if (!parts) return "—"
  return `${parts.day} ${azerbaijaniMonths[Number(parts.month) - 1] ?? ""} ${parts.year}`
}

export function formatAzerbaijaniDateTime(value: string): string {
  const parts = getParts(value)
  if (!parts) return "—"
  return `${formatAzerbaijaniDate(value)} · ${parts.hour}:${parts.minute}`
}
