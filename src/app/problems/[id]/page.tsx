import { PageShell } from "@/components/layout/page-shell"
import { notFound } from "next/navigation"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { cookies } from "next/headers"
import Link from "next/link"
import { ProblemQuestion } from "@/components/problem-question"
import { ProblemsetLogo } from "@/components/problems/problemset-logo"

export default async function ProblemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    returnTo?: string | string[]
    previousProblemId?: string | string[]
    nextProblemId?: string | string[]
  }>
}) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const session = await getAuthSession()
  const supabase = createClient(await cookies())

  const { data: question, error } = await supabase
    .from("questions")
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_at",
    )
    .eq("id", id)
    .maybeSingle()

  let questionChoices: { id: string; text: string }[] = []
  if (question) {
    const { data: choices } = await supabase
      .from("question_choices")
      .select("id, text")
      .eq("question_id", id)
      .order("order", { ascending: true })
    questionChoices = (choices ?? []).map((c) => ({
      id: c.id,
      text: c.text,
    }))
  }

  if (error) {
    console.error("Error fetching problem:", error)
    notFound()
  }

  if (!question || (!question.is_published && session?.user.role !== "admin")) {
    notFound()
  }

  const firstValue = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value
  const rawReturnTo = firstValue(query.returnTo)
  let returnTo =
    question.level === "JUNIOR"
      ? "/problems?division=junior"
      : question.level === "SENIOR"
        ? "/problems?division=senior"
        : "/problems"
  if (
    rawReturnTo?.startsWith("/") &&
    !rawReturnTo.startsWith("//") &&
    !rawReturnTo.includes("\\")
  ) {
    try {
      const validatedUrl = new URL(rawReturnTo, "https://fizika-platformasi.invalid")
      if (
        validatedUrl.origin === "https://fizika-platformasi.invalid" &&
        ["/problems", "/problemset", "/junior", "/senior"].includes(validatedUrl.pathname) &&
        !validatedUrl.hash
      ) {
        returnTo = `${validatedUrl.pathname}${validatedUrl.search}`
      }
    } catch {
      console.warn("Ignoring malformed Problemset return URL")
    }
  }

  const candidateIds = [
    firstValue(query.previousProblemId),
    firstValue(query.nextProblemId),
  ].filter(
    (candidate): candidate is string =>
      typeof candidate === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        candidate,
      ) &&
      candidate !== id,
  )
  const adjacentQuestions = new Map<string, { id: string; title: string }>()
  if (candidateIds.length) {
    let adjacentQuery = supabase
      .from("questions")
      .select("id, title")
      .in("id", candidateIds)
      .eq("is_published", true)
    if (question.level === "JUNIOR" || question.level === "SENIOR") {
      adjacentQuery = adjacentQuery.in("level", [question.level, "BOTH"])
    } else if (question.level === "BOTH") {
      adjacentQuery = adjacentQuery.eq("level", "BOTH")
    }
    const { data: adjacent, error: adjacentError } = await adjacentQuery
    if (adjacentError) {
      console.error("Could not verify adjacent Problemset questions:", adjacentError)
      throw new Error("Problemset naviqasiyasını yükləmək olmadı.")
    }
    for (const item of adjacent ?? []) {
      adjacentQuestions.set(item.id, item)
    }
  }
  const previousId = firstValue(query.previousProblemId)
  const nextId = firstValue(query.nextProblemId)
  const previousQuestion = adjacentQuestions.get(previousId ?? "")
  const nextQuestion = adjacentQuestions.get(nextId ?? "")
  const adjacentQuestionHref = (
    questionId: string,
    previousProblemId?: string,
    nextProblemId?: string,
  ) => {
    const navigation = new URLSearchParams({ returnTo })
    if (previousProblemId) navigation.set("previousProblemId", previousProblemId)
    if (nextProblemId) navigation.set("nextProblemId", nextProblemId)
    return `/problems/${encodeURIComponent(questionId)}?${navigation.toString()}`
  }

  const { data: progress, error: progressError } = session
    ? await supabase
        .from("user_progress")
        .select("id, status")
        .eq("user_id", session.user.id)
        .eq("question_id", id)
        .maybeSingle()
    : { data: null, error: null }

  if (progressError) {
    console.error("Error fetching progress:", progressError)
  }

  const isSolved = session ? progress?.status === "completed" : false

  return (
    <PageShell>
      <div className="mx-auto max-w-7xl bg-surface-reading px-4 py-6 sm:px-6 lg:px-8">
        <nav
          aria-label="Məsələ toplusu naviqasiyası"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3"
        >
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <ProblemsetLogo className="h-10 w-10" />
            <Link
              href={returnTo}
              className="font-medium text-accent hover:underline"
            >
              ← Məsələ toplusu
            </Link>
            <span className="text-muted-foreground" aria-hidden="true">
              /
            </span>
            <span className="text-muted-foreground">{question.title}</span>
          </div>
          <div className="flex gap-2">
            {previousQuestion && (
              <Link
                href={adjacentQuestionHref(previousQuestion.id, undefined, id)}
                className="rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-surface-muted"
              >
                ← Əvvəlki məsələ
              </Link>
            )}
            {nextQuestion && (
              <Link
                href={adjacentQuestionHref(nextQuestion.id, id, undefined)}
                className="rounded-md border border-input px-3 py-2 text-sm text-foreground hover:bg-surface-muted"
              >
                Növbəti məsələ →
              </Link>
            )}
          </div>
        </nav>
        <ProblemQuestion
          id={id}
          question={question}
          choices={questionChoices}
          isSolved={isSolved}
          progressStatus={progress?.status ?? null}
          session={session}
        />
      </div>
    </PageShell>
  )
}
