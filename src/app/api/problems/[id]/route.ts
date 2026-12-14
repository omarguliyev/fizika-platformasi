import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { isMathExpressionValid } from "@/lib/math-expression-grading"

type RouteContext = { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const { id } = await params

  const supabase = createClient(await cookies())
  let query = supabase
    .from("questions")
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_by, created_at, updated_at",
    )

  if (!isAdmin) {
    query = query.eq("is_published", true)
  }

  const { data: question, error } = await query
    .eq("id", id)
    .maybeSingle()
  if (error) {
    console.error("Error fetching problem:", error)
    return NextResponse.json({ error: "Məsələni yükləmək olmadı." }, { status: 500 })
  }
  if (!question) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  return NextResponse.json({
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
  })
}

export async function PUT(request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id } = await params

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
  const difficulty = typeof data.difficulty === "string" ? data.difficulty : ""
  const questionType = typeof data.question_type === "string" ? data.question_type : "written"
  const acceptedAnswers =
    typeof data.accepted_answers === "string"
      ? data.accepted_answers.split(/\r?\n/).map((answer) => answer.trim()).filter(Boolean)
      : []
  const mathGradingMode =
    typeof data.math_grading_mode === "string" ? data.math_grading_mode : ""
  const tolerance =
    data.tolerance == null || data.tolerance === "" ? null : Number(data.tolerance)
  const imageUrl = typeof data.image_url === "string" && data.image_url ? data.image_url : null
  const pdfUrl = typeof data.pdf_url === "string" && data.pdf_url ? data.pdf_url : null
  const source = typeof data.source === "string" ? data.source.trim() || null : null
  const level = typeof data.level === "string" ? data.level : ""
  const sourceType = typeof data.source_type === "string" ? data.source_type : "original"
  const sourceContestId = typeof data.source_contest_id === "string" ? data.source_contest_id : null
  const sourcePastPaperId = typeof data.source_past_paper_id === "string" ? data.source_past_paper_id : null
  const sourceYear = data.source_year != null ? Number(data.source_year) : null
  const sourceProblemNumber = typeof data.source_problem_number === "string" ? data.source_problem_number.trim() || null : null
  const isPublished = typeof data.is_published === "boolean" ? data.is_published : false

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
  const { data: existing, error: fetchError } = await supabase
    .from("questions")
    .select("id, question_type")
    .eq("id", id)
    .maybeSingle()
  if (fetchError) {
    console.error("Error checking problem existence:", fetchError)
    return NextResponse.json({ error: "Məsələni yoxlamaq olmadı." }, { status: 500 })
  }
  if (!existing) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  const { data: question, error } = await supabase
    .from("questions")
    .update({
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
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_by, created_at, updated_at",
    )
    .single()

  if (error) {
    console.error("Error updating problem:", error)
    return NextResponse.json({ error: "Məsələni yeniləmək olmadı." }, { status: 500 })
  }

  if (questionType === "mathematical") {
    const { error: solutionError } = await supabase
      .from("question_solutions")
      .upsert(
        {
          question_id: id,
          correct_answer: acceptedAnswers[0],
          accepted_answers: acceptedAnswers.join("\n"),
          tolerance,
          math_grading_mode: mathGradingMode,
        },
        { onConflict: "question_id" },
      )
    if (solutionError) {
      console.error("Error saving updated problem math answer key:", solutionError)
      return NextResponse.json({ error: "Problem cavab açarını saxlamaq olmadı." }, { status: 500 })
    }
  } else if (existing.question_type === "mathematical") {
    const { error: clearMathKeyError } = await supabase
      .from("question_solutions")
      .update({
        correct_answer: null,
        accepted_answers: null,
        tolerance: null,
        math_grading_mode: null,
      })
      .eq("question_id", id)
    if (clearMathKeyError) {
      console.error("Error clearing previous math answer key:", clearMathKeyError)
      return NextResponse.json({ error: "Əvvəlki riyazi cavab açarını yeniləmək olmadı." }, { status: 500 })
    }
  }

  return NextResponse.json({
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
  })
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id } = await params

  const supabase = createClient(await cookies())
  const { data: existing, error: fetchError } = await supabase
    .from("questions")
    .select("id, title")
    .eq("id", id)
    .maybeSingle()
  if (fetchError) {
    console.error("Error checking problem existence:", fetchError)
    return NextResponse.json({ error: "Məsələni yoxlamaq olmadı." }, { status: 500 })
  }
  if (!existing) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  const { error } = await supabase.from("questions").delete().eq("id", id)
  if (error) {
    console.error("Error deleting problem:", error)
    return NextResponse.json({ error: "Məsələni silmək olmadı." }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
