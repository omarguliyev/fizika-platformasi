import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { isMathExpressionValid } from "@/lib/math-expression-grading"

const DEFAULT_LIMIT = 25
const MAX_LIMIT = 100

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const params = request.nextUrl.searchParams
  const limit = Math.min(Math.max(Number(params.get("limit") ?? DEFAULT_LIMIT), 1), MAX_LIMIT)
  const offset = Math.max(Number(params.get("offset") ?? "0"), 0)

  const supabase = createClient(await cookies())
  let query = supabase
    .from("questions")
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_by, created_at, updated_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + limit - 1)

  if (!isAdmin) {
    query = query.eq("is_published", true)
  }

  const search = params.get("search")
  if (search) {
    query = query.or(`title.ilike.%${search}%,statement.ilike.%${search}%`)
  }

  const level = params.get("level")
  if (level === "JUNIOR" || level === "SENIOR" || level === "BOTH") {
    query = query.in("level", [level, "BOTH"])
  } else if (level) {
    query = query.eq("level", level)
  }

  const difficulty = params.get("difficulty")
  if (difficulty === "easy" || difficulty === "medium" || difficulty === "hard") {
    query = query.eq("difficulty", difficulty)
  }

  const topic = params.get("topic")
  if (topic) {
    query = query.eq("topic", topic)
  }

  const sourceType = params.get("source_type")
  if (sourceType === "original" || sourceType === "contest" || sourceType === "past_paper") {
    query = query.eq("source_type", sourceType)
  }

  const sourceYear = params.get("source_year")
  if (sourceYear && !Number.isNaN(Number(sourceYear))) {
    query = query.eq("source_year", Number(sourceYear))
  }

  const { data: questions, error, count } = await query
  if (error) {
    console.error("Error fetching problems:", error)
    return NextResponse.json({ error: "Məsələləri yükləmək olmadı." }, { status: 500 })
  }

  let solutionsByQuestion = new Map<string, {
    accepted_answers: string | null
    tolerance: number | null
    math_grading_mode: string | null
  }>()
  if (isAdmin && questions?.length) {
    const { data: solutions, error: solutionsError } = await supabase
      .from("question_solutions")
      .select("question_id, accepted_answers, tolerance, math_grading_mode")
      .in("question_id", questions.map((question) => question.id))
    if (solutionsError) {
      console.error("Error fetching problem answer keys:", solutionsError)
      return NextResponse.json({ error: "Problem cavab açarlarını yükləmək olmadı." }, { status: 500 })
    }
    solutionsByQuestion = new Map(
      (solutions ?? []).map((solution) => [
        solution.question_id,
        {
          accepted_answers: solution.accepted_answers,
          tolerance: solution.tolerance,
          math_grading_mode: solution.math_grading_mode,
        },
      ]),
    )
  }

  return NextResponse.json({
    data: (questions ?? []).map((q) => ({
      id: q.id,
      title: q.title,
      statement: q.statement,
      topic: q.topic,
      subtopic: q.subtopic,
      difficulty: q.difficulty,
      questionType: q.question_type,
      imageUrl: q.image_url,
      pdfUrl: q.pdf_url,
      source: q.source,
      level: q.level,
      sourceType: q.source_type,
      sourceContestId: q.source_contest_id,
      sourcePastPaperId: q.source_past_paper_id,
      sourceYear: q.source_year,
      sourceProblemNumber: q.source_problem_number,
      isPublished: q.is_published,
      createdBy: q.created_by,
      createdAt: q.created_at,
      updatedAt: q.updated_at,
      ...(isAdmin
        ? {
            acceptedAnswers: solutionsByQuestion.get(q.id)?.accepted_answers ?? "",
            tolerance: solutionsByQuestion.get(q.id)?.tolerance ?? null,
            mathGradingMode: solutionsByQuestion.get(q.id)?.math_grading_mode ?? null,
          }
        : {}),
    })),
    count: count ?? 0,
    hasMore: offset + limit < (count ?? 0),
  })
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  const data = body as Record<string, unknown>
  const title = typeof data.title === "string" ? data.title.trim() : ""
  const statement = typeof data.statement === "string" ? data.statement.trim() : ""
  const topic = typeof data.topic === "string" ? data.topic.trim() : ""
  const subtopic = typeof data.subtopic === "string" ? data.subtopic.trim() || null : null
  const difficulty =
    typeof data.difficulty === "string" ? data.difficulty : ""
  const questionType =
    typeof data.question_type === "string" ? data.question_type : "written"
  const acceptedAnswers =
    typeof data.accepted_answers === "string"
      ? data.accepted_answers.split(/\r?\n/).map((answer) => answer.trim()).filter(Boolean)
      : []
  const mathGradingMode =
    typeof data.math_grading_mode === "string" ? data.math_grading_mode : ""
  const tolerance =
    data.tolerance == null || data.tolerance === "" ? null : Number(data.tolerance)
  const imageUrl =
    typeof data.image_url === "string" && data.image_url ? data.image_url : null
  const pdfUrl =
    typeof data.pdf_url === "string" && data.pdf_url ? data.pdf_url : null
  const source =
    typeof data.source === "string" ? data.source.trim() || null : null
  const level =
    typeof data.level === "string" ? data.level : ""
  const sourceType =
    typeof data.source_type === "string" ? data.source_type : "original"
  const sourceContestId =
    typeof data.source_contest_id === "string" && data.source_contest_id
      ? data.source_contest_id
      : null
  const sourcePastPaperId =
    typeof data.source_past_paper_id === "string" && data.source_past_paper_id
      ? data.source_past_paper_id
      : null
  const sourceYear =
    data.source_year != null ? Number(data.source_year) : null
  const sourceProblemNumber =
    typeof data.source_problem_number === "string"
      ? data.source_problem_number.trim() || null
      : null
  const isPublished = data.is_published !== "false" && data.is_published !== false

  if (!title || title.length > 120) {
    return NextResponse.json(
      { error: "Məsələ başlığı 1-120 simvol olmalıdır." },
      { status: 400 },
    )
  }
  if (!statement || statement.length > 20000) {
    return NextResponse.json(
      { error: "Məsələ mətnini daxil edin." },
      { status: 400 },
    )
  }
  if (!topic || topic.length > 120) {
    return NextResponse.json(
      { error: "Mövzu tələb olunur." },
      { status: 400 },
    )
  }
  if (!["easy", "medium", "hard"].includes(difficulty)) {
    return NextResponse.json(
      { error: "Səviyyə easy, medium və ya hard olmalıdır." },
      { status: 400 },
    )
  }
  if (!["multiple_choice", "written", "numerical", "mathematical"].includes(questionType)) {
    return NextResponse.json(
      { error: "Sual tipi multiple_choice, written, numerical və ya mathematical olmalıdır." },
      { status: 400 },
    )
  }
  if (questionType === "mathematical") {
    if (
      !acceptedAnswers.length ||
      acceptedAnswers.some((answer) => answer.length > 2000 || !isMathExpressionValid(answer))
    ) {
      return NextResponse.json(
        { error: "Düzgün riyazi ifadələri daxil edin (hər sətirdə biri)." },
        { status: 400 },
      )
    }
    if (!["symbolic", "numeric"].includes(mathGradingMode)) {
      return NextResponse.json({ error: "Riyazi cavabın yoxlama üsulunu seçin." }, { status: 400 })
    }
    if (tolerance != null && (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1_000_000)) {
      return NextResponse.json({ error: "Tolerans 0 və 1,000,000 arasında olmalıdır." }, { status: 400 })
    }
  }
  if (!["JUNIOR", "SENIOR", "BOTH"].includes(level)) {
    return NextResponse.json(
      { error: "Səviyyə Junior, Senior və ya hər iki bölmə olmalıdır." },
      { status: 400 },
    )
  }
  if (!["original", "contest", "past_paper"].includes(sourceType)) {
    return NextResponse.json(
      { error: "Mənbə tipi original, contest və ya past_paper olmalıdır." },
      { status: 400 },
    )
  }
  if (sourceYear != null && (Number.isNaN(sourceYear) || sourceYear < 1900 || sourceYear > 2100)) {
    return NextResponse.json(
      { error: "Mənbə ili 1900-2100 arasında olmalıdır." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())

  // Pre-flight: confirm the admin profile exists so the error is actionable
  // when the user has an auth session but no profiles row with role='admin'.
  const { data: adminProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", session.user.id)
    .eq("role", "admin")
    .maybeSingle()
  if (profileError) {
    console.error("Error checking admin profile:", profileError)
    return NextResponse.json({ error: "Profil yoxlanılarkən xəta baş verdi." }, { status: 500 })
  }
  if (!adminProfile) {
    return NextResponse.json(
      {
        error:
          "Admin profili tapılmadı. İstifadəçinin profiles səviyyəsi 'admin' olmalıdır.",
      },
      { status: 403 },
    )
  }

  const { data: question, error } = await supabase
    .from("questions")
    .insert({
      title,
      statement,
      topic,
      subtopic,
      difficulty,
      question_type: questionType,
      image_url: imageUrl,
      pdf_url: pdfUrl,
      source,
      level,
      source_type: sourceType,
      source_contest_id: sourceContestId,
      source_past_paper_id: sourcePastPaperId,
      source_year: sourceYear,
      source_problem_number: sourceProblemNumber,
      is_published: isPublished,
      created_by: session.user.id,
    })
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_by, created_at, updated_at",
    )
    .single()

  if (error) {
    console.error("Error creating problem:", error)
    const message =
      error.message && error.message.includes("row-level security")
        ? "Məsələni yaradmaq olmadı: RLS icazəsi yoxdur. Admin profilinizi yoxlayın."
        : "Məsələni yaradmaq olmadı."
    return NextResponse.json({ error: message }, { status: 500 })
  }
  if (!question) {
    console.error("Error creating problem: Supabase insert returned no data and no error")
    return NextResponse.json(
      { error: "Məsələni yaradmaq olmadı. Veritabanı cavab vermedi." },
      { status: 500 },
    )
  }

  if (questionType === "mathematical") {
    const { error: solutionError } = await supabase
      .from("question_solutions")
      .upsert(
        {
          question_id: question.id,
          correct_answer: acceptedAnswers[0],
          accepted_answers: acceptedAnswers.join("\n"),
          tolerance,
          math_grading_mode: mathGradingMode,
        },
        { onConflict: "question_id" },
      )
    if (solutionError) {
      console.error("Error saving problem math answer key:", solutionError)
      const { error: cleanupError } = await supabase.from("questions").delete().eq("id", question.id)
      if (cleanupError) console.error("Could not clean up problem with missing answer key:", cleanupError)
      return NextResponse.json({ error: "Problem cavab açarını saxlamaq olmadı." }, { status: 500 })
    }
  }

  return NextResponse.json(
    {
      id: question.id,
      title: question.title,
      statement: question.statement,
      topic: question.topic,
      subtopic: question.subtopic,
      difficulty: question.difficulty,
      questionType: question.question_type,
      imageUrl: question.image_url,
      pdfUrl: question.pdf_url,
      source: question.source,
      level: question.level,
      sourceType: question.source_type,
      sourceContestId: question.source_contest_id,
      sourcePastPaperId: question.source_past_paper_id,
      sourceYear: question.source_year,
      sourceProblemNumber: question.source_problem_number,
      isPublished: question.is_published,
      createdBy: question.created_by,
      createdAt: question.created_at,
      updatedAt: question.updated_at,
      ...(questionType === "mathematical"
        ? {
            acceptedAnswers: acceptedAnswers.join("\n"),
            tolerance,
            mathGradingMode,
          }
        : {}),
    },
    { status: 201 },
  )
}
