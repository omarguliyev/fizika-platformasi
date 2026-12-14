"use client"

import { useState } from "react"
import type {
  XpChartPoint,
  XpHistory,
  XpHistoryPoint,
} from "@/lib/profile-data"
import {
  formatAzerbaijaniDate,
  formatAzerbaijaniDateTime,
} from "@/lib/date-format"

const chartWidth = 1000
const chartHeight = 300
const chartLeft = 64
const chartRight = 24
const chartTop = 20
const chartBottom = 44
const listPageSize = 10
type AccountStartPoint = {
  id: string
  date: string
  amount: number
  balance: number
  previousBalance: number
  contestId: null
  contestTitle: null
  rank: null
  points: null
  maxPoints: null
  ratingChange: null
  ratingAfter: null
}

type PositionedPoint = (XpChartPoint | AccountStartPoint) & {
  index: number
  timestamp: number
  x: number
  y: number
}

const transactionLabels: Record<XpHistoryPoint["transactionType"], string> = {
  contest_reward: "Kontest",
  first_contest_reward: "İlk kontest",
  problemset_reward: "Məsələ toplusu",
  admin_adjustment: "Balans düzəlişi",
  bonus: "Bonus",
  legacy_adjustment: "Tarixi balans",
}

function formatAmount(amount: number): string {
  return `${amount > 0 ? "+" : ""}${amount.toLocaleString("az-AZ")} XP`
}

function getNiceStep(maximum: number): number {
  const rawStep = maximum / 4
  if (rawStep <= 0) return 0.25
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalized = rawStep / magnitude
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10
  return factor * magnitude
}

export function XpHistory({
  history,
  accountCreatedAt,
}: {
  history: XpHistory
  accountCreatedAt: string
}) {
  const firstTransactionTimestamp = history.chartPoints
    .map((point) => new Date(point.date).getTime())
    .filter(Number.isFinite)
    .reduce(
      (minimum, timestamp) => Math.min(minimum, timestamp),
      Number.POSITIVE_INFINITY,
    )
  const accountCreatedTimestamp = new Date(accountCreatedAt).getTime()
  const accountStartTimestamp = Number.isFinite(firstTransactionTimestamp)
    ? Math.min(accountCreatedTimestamp, firstTransactionTimestamp)
    : accountCreatedTimestamp
  const accountStart: AccountStartPoint = {
    id: "xp-account-start",
    date: Number.isFinite(accountStartTimestamp)
      ? new Date(accountStartTimestamp).toISOString()
      : accountCreatedAt,
    amount: 0,
    balance: 0,
    previousBalance: 0,
    contestId: null,
    contestTitle: null,
    rank: null,
    points: null,
    maxPoints: null,
    ratingChange: null,
    ratingAfter: null,
  }
  const chartPoints: PositionedPoint[] = [accountStart, ...history.chartPoints].map((point, index) => ({
    ...point,
    index,
    timestamp: new Date(point.date).getTime(),
    x: 0,
    y: 0,
  }))
  const validTimes = chartPoints
    .map((point) => point.timestamp)
    .filter(Number.isFinite)
  const firstTime = validTimes.reduce(
    (minimum, timestamp) => Math.min(minimum, timestamp),
    Number.POSITIVE_INFINITY,
  )
  const lastTime = validTimes.reduce(
    (maximum, timestamp) => Math.max(maximum, timestamp),
    Number.NEGATIVE_INFINITY,
  )
  const chartFirstTime = Number.isFinite(firstTime) ? firstTime : 0
  const chartLastTime = Number.isFinite(lastTime) ? lastTime : 0
  const timeRange = chartLastTime - chartFirstTime
  const plotWidth = chartWidth - chartLeft - chartRight
  const plotHeight = chartHeight - chartTop - chartBottom
  const maxBalance = chartPoints.reduce(
    (maximum, point) => Math.max(maximum, point.balance),
    0,
  )
  const axisStep = getNiceStep(maxBalance * 1.08)
  const yMax = Math.max(
    4,
    axisStep,
    Math.ceil((maxBalance * 1.08) / axisStep) * axisStep,
  )
  const yFor = (value: number) =>
    chartTop + ((yMax - value) / yMax) * plotHeight
  const positionedPoints = chartPoints.map((point) => ({
    ...point,
    x:
      chartLeft +
      (timeRange > 0 && Number.isFinite(point.timestamp)
        ? ((point.timestamp - chartFirstTime) / timeRange) * plotWidth
        : chartPoints.length > 1
          ? (point.index / (chartPoints.length - 1)) * plotWidth
          : 0),
    y: yFor(point.balance),
  }))
  const linePath = positionedPoints
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ")
  const [selectedId, setSelectedId] = useState(
    chartPoints[chartPoints.length - 1]?.id ?? accountStart.id,
  )
  const [visibleCount, setVisibleCount] = useState(listPageSize)
  const selectedPoint =
    positionedPoints.find((point) => point.id === selectedId) ??
    positionedPoints[positionedPoints.length - 1]
  const orderedTransactions = [...history.points].reverse()
  const visibleTransactions = orderedTransactions.slice(0, visibleCount)
  const balanceTicks = [0, 1, 2, 3, 4].map((step) => (yMax * (4 - step)) / 4)
  const description =
    "transactionType" in selectedPoint
      ? selectedPoint.contestId
        ? selectedPoint.contestTitle ?? selectedPoint.description
        : `${transactionLabels[selectedPoint.transactionType]} — ${selectedPoint.description}`
      : "Hesabın başlanğıcı"

  function selectTransaction(point: XpHistoryPoint) {
    setSelectedId(point.chartPointId)
    const reverseIndex = orderedTransactions.findIndex(
      (transaction) => transaction.id === point.id,
    )
    if (reverseIndex >= visibleCount) {
      setVisibleCount(Math.ceil((reverseIndex + 1) / listPageSize) * listPageSize)
    }
  }

  return (
    <section className="border border-border bg-background">
      <h2 className="border-b border-border bg-surface-muted px-3 py-2 text-xs font-semibold text-foreground">
        XP balansının tarixçəsi
      </h2>
      <div className="p-3 text-[13px]">
        {history.warning && (
          <p role="status" className="mb-3 text-xs text-muted-foreground">
            {history.warning}
          </p>
        )}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-xs text-muted-foreground">Cari XP balansı</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
              {history.currentXp.toLocaleString("az-AZ")} XP
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Bütün qeydə alınmış XP dəyişiklikləri
          </p>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">
          Hesab yaradılarkən XP 0-dan başlayır; hər XP əməliyyatı yekun XP
          balansına təsirini göstərir.
        </p>
        <div className="overflow-x-auto">
          <svg
            aria-label="Tarixə görə ümumi XP balansı"
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="h-[260px] w-full min-w-[640px]"
          >
            {balanceTicks.map((value, index) => {
              const y = yFor(value)
              return (
                <g key={index}>
                  <line
                    x1={chartLeft}
                    y1={y}
                    x2={chartWidth - chartRight}
                    y2={y}
                    className="stroke-border"
                    strokeWidth="1"
                  />
                  <text
                    x={chartLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-muted-foreground"
                    fontSize="11"
                  >
                    {Math.round(value).toLocaleString("az-AZ")}
                  </text>
                </g>
              )
            })}
            <line
              x1={chartLeft}
              y1={chartTop}
              x2={chartLeft}
              y2={chartHeight - chartBottom}
              className="stroke-border"
              strokeWidth="1"
            />
            <line
              x1={chartLeft}
              y1={chartHeight - chartBottom}
              x2={chartWidth - chartRight}
              y2={chartHeight - chartBottom}
              className="stroke-border"
              strokeWidth="1"
            />
            <path
              d={linePath}
              fill="none"
              className="stroke-accent"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            {positionedPoints.map((point) => {
              const isSelected = point.id === selectedPoint.id
              const label = getPointLabel(point)
              return (
                <circle
                  key={point.id}
                  cx={point.x}
                  cy={point.y}
                  r={isSelected ? 7 : 5}
                  role="button"
                  tabIndex={0}
                  aria-label={label}
                  aria-pressed={isSelected}
                  className="cursor-pointer fill-background stroke-accent focus:outline-none"
                  strokeWidth={isSelected ? 4 : 3}
                  onClick={() => setSelectedId(point.id)}
                  onFocus={() => setSelectedId(point.id)}
                  onPointerEnter={() => setSelectedId(point.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault()
                      setSelectedId(point.id)
                    }
                  }}
                >
                  <title>{label}</title>
                </circle>
              )
            })}
            {[0, 1, 2].map((step) => {
              const fraction = step / 2
              const timestamp = chartFirstTime + timeRange * fraction
              return (
                <text
                  key={step}
                  x={chartLeft + plotWidth * fraction}
                  y={chartHeight - 12}
                  textAnchor={step === 0 ? "start" : step === 2 ? "end" : "middle"}
                  className="fill-muted-foreground"
                  fontSize="11"
                >
                  {formatAzerbaijaniDateTime(new Date(timestamp).toISOString())}
                </text>
              )
            })}
          </svg>
        </div>
        <div
          aria-live="polite"
          className="mt-3 border-l-2 border-accent bg-surface-muted px-3 py-2 text-xs"
        >
          <p className="font-medium text-foreground">{description}</p>
          <p className="mt-1 text-muted-foreground">
            {formatAzerbaijaniDateTime(selectedPoint.date)}
          </p>
          {"transactionType" in selectedPoint ? (
            <p className="mt-1 tabular-nums text-foreground">
              {selectedPoint.contestId && selectedPoint.rank !== null && (
                <>Yer: #{selectedPoint.rank} · </>
              )}
              {selectedPoint.contestId &&
                selectedPoint.points !== null &&
                selectedPoint.maxPoints !== null && (
                <>Xal: {selectedPoint.points}/{selectedPoint.maxPoints} · </>
              )}
              {selectedPoint.contestId && selectedPoint.ratingChange !== null && (
                <>
                  Reytinq: {formatRatingChange(selectedPoint.ratingChange)}
                  {selectedPoint.ratingAfter !== null
                    ? ` (${selectedPoint.ratingAfter})`
                    : ""} ·{" "}
                </>
              )}
              {transactionLabels[selectedPoint.transactionType]} ·{" "}
              {formatAmount(selectedPoint.amount)} ·{" "}
              {selectedPoint.previousBalance.toLocaleString("az-AZ")} →{" "}
              {selectedPoint.balance.toLocaleString("az-AZ")}
            </p>
          ) : (
            <p className="mt-1 tabular-nums text-foreground">
              0 XP · {selectedPoint.balance.toLocaleString("az-AZ")} XP
            </p>
          )}
        </div>
        <div className="mt-4 border-t border-border pt-3">
          <h3 className="mb-2 text-xs font-semibold text-foreground">
            Son XP fəaliyyətləri
          </h3>
          {visibleTransactions.length ? (
            <>
              <ul className="divide-y divide-border">
                {visibleTransactions.map((point) => (
                  <li key={point.id}>
                    <button
                      type="button"
                      aria-current={
                        point.chartPointId === selectedPoint.id ? "true" : undefined
                      }
                      className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-left text-xs hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                      onClick={() => selectTransaction(point)}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground">
                          {point.contestTitle ?? point.description}
                        </span>
                        <span className="mt-0.5 block text-muted-foreground">
                          {transactionLabels[point.transactionType]} ·{" "}
                          {formatAzerbaijaniDate(point.date)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold tabular-nums text-foreground">
                          {formatAmount(point.amount)}
                        </span>
                        <span className="mt-0.5 block tabular-nums text-muted-foreground">
                          Balans: {point.balance.toLocaleString("az-AZ")} XP
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {visibleCount < orderedTransactions.length && (
                <button
                  type="button"
                  className="mt-3 text-xs font-medium text-accent underline hover:no-underline"
                  onClick={() => setVisibleCount((count) => count + listPageSize)}
                >
                  Daha çox göstər
                </button>
              )}
            </>
          ) : (
            <p className="py-2 text-xs text-muted-foreground">
              XP dəyişikliyi qeydə alınmayıb.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function getPointLabel(
  point: XpChartPoint | AccountStartPoint,
): string {
  if (!("transactionType" in point)) {
    return `Hesabın başlanğıcı · 0 XP · ${formatAzerbaijaniDateTime(point.date)}`
  }
  const title = point.contestId
    ? point.contestTitle ?? point.description
    : `${transactionLabels[point.transactionType]} — ${point.description}`
  const placement =
    point.contestId && point.rank !== null ? ` · Yer: #${point.rank}` : ""
  const rating =
    !point.contestId || point.ratingChange === null
      ? ""
      : ` · Reytinq dəyişikliyi: ${formatRatingChange(point.ratingChange)}${
          point.ratingAfter === null ? "" : ` (${point.ratingAfter})`
        }`
  return `${title}${placement} · ${formatAzerbaijaniDate(point.date)} · ${formatAmount(
    point.amount,
  )} · Yeni balans: ${point.balance.toLocaleString("az-AZ")} XP${rating}`
}

function formatRatingChange(value: number): string {
  return `${value > 0 ? "+" : ""}${value}`
}
