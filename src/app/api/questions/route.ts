import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"
import { isMathExpressionValid } from "@/lib/math-expression-grading"

const difficulties = new Set(["easy", "medium", "hard"])
const levels = new Set(["JUNIOR", "SENIOR", "BOTH"])
const sourceTypes = new Set(["original", "contest", "past_paper"])
const questionTypes = new Set([
  "multiple_choice",
  "multiple_select",
  "written",
  "numerical",
  "mathematical",
])

// Frontend questionType values -> DB question_type values.
const QUESTION_TYPE_MAP: Record<string, string> = {
  OPEN_ANSWER: "written",
  MULTIPLE_CHOICE: "multiple_choice",
  MULTIPLE_SELECT: "multiple_select",
  MATH_EXPRESSION: "mathematical",
}

type ChoiceInput = {
  text: string
  order?: number
  isCorrect?: boolean
}

type QuestionInput = {
  title: string
  statement: string
  topic: string
  subtopic?: string | null
  difficulty: string
  questionType: string
  imageUrl?: string | null
  pdfUrl?: string | null
  source?: string | null
  level: string
  sourceType?: string | null
  sourceYear?: number | null
  sourceProblemNumber?: number | null
  isPublished?: boolean
  choices?: ChoiceInput[]
  acceptedAnswers?: string | null
  mathGradingMode?: string | null
  tolerance?: number | null
  solution?: string | null
  correctChoiceId?: string | null
}

type QuestionRow = {
  id: string
  title: string
  statement: string
  topic: string | null
  subtopic: string | null
  difficulty: string | null
  question_type: string | null
  image_url: string | null
  pdf_url: string | null
  source: string | null
  level: string | null
  source_type: string | null
  source_contest_id: string | null
  source_past_paper_id: string | null
  source_year: number | null
  source_problem_number: number | null
  is_published: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

function normalizeQuestion(body: Record<string, unknown>): QuestionInput {
  const title = typeof body.title === "string" ? body.title.trim() : ""
  const statement = typeof body.statement === "string" ? body.statement.trim() : ""
  const topic = typeof body.topic === "string" ? body.topic.trim() : ""
  const subtopic =
    typeof body.subtopic === "string" ? body.subtopic.trim() || null : null
  const difficulty = typeof body.difficulty === "string" ? body.difficulty : ""
  const questionType = typeof body.questionType === "string" ? body.questionType : ""
  const imageUrl =
    typeof body.imageUrl === "string" ? body.imageUrl.trim() || null : null
  const pdfUrl = typeof body.pdfUrl === "string" ? body.pdfUrl.trim() || null : null
  const source = typeof body.source === "string" ? body.source.trim() || null : null
  const level = typeof body.level === "string" ? body.level : ""
  const sourceType =
    typeof body.sourceType === "string" ? body.sourceType : ""
  const sourceYearRaw = body.sourceYear
  const sourceYear =
    typeof sourceYearRaw === "string" && /^\d{4}$/.test(sourceYearRaw.trim())
      ? Number(sourceYearRaw.trim())
      : sourceYearRaw != null ? Number(sourceYearRaw) : null
  const sourceProblemNumberRaw = body.sourceProblemNumber
  const sourceProblemNumber =
    typeof sourceProblemNumberRaw === "string" &&
    /^\d+$/.test(sourceProblemNumberRaw.trim())
      ? Number(sourceProblemNumberRaw.trim())
      : sourceProblemNumberRaw != null ? Number(sourceProblemNumberRaw) : null
  const isPublished = body.isPublished !== "false" && body.isPublished !== false

  const rawChoices = body.choices
  let choices: ChoiceInput[] = []
  if (Array.isArray(rawChoices)) {
    choices = rawChoices
      .filter(
        (c): c is ChoiceInput =>
          typeof c === "object" && c !== null && typeof c.text === "string",
      )
      .map((c) => ({
        text: c.text.trim(),
        order: typeof c.order === "number" ? c.order : 0,
        isCorrect: typeof c.isCorrect === "boolean" ? c.isCorrect : false,
      }))
  }

  const acceptedAnswers =
    typeof body.acceptedAnswers === "string"
      ? body.acceptedAnswers.trim() || null
      : body.acceptedAnswers != null
        ? String(body.acceptedAnswers)
        : null
  const toleranceRaw = body.tolerance
  const tolerance =
    typeof toleranceRaw === "number" ? toleranceRaw :
    typeof toleranceRaw === "string" && toleranceRaw.trim() !== ""
      ? Number(toleranceRaw)
      : null
  const solution =
    typeof body.solution === "string" ? body.solution.trim() || null : null
  const correctChoiceId =
    typeof body.correctChoiceId === "string"
      ? body.correctChoiceId.trim() || null
      : null
  const mathGradingMode =
    typeof body.mathGradingMode === "string" ? body.mathGradingMode : null

  return {
    title,
    statement,
    topic,
    subtopic,
    difficulty,
    questionType,
    imageUrl,
    pdfUrl,
    source,
    level,
    sourceType,
    sourceYear,
    sourceProblemNumber,
    isPublished,
    choices,
    acceptedAnswers,
    mathGradingMode,
    tolerance,
    solution,
    correctChoiceId,
  }
}

function mapDbQuestionType(questionType: string): string {
  return QUESTION_TYPE_MAP[questionType] ?? questionType
}

export async function GET(request: NextRequest) {
  const session = await getAuthSession()
  const isAdmin = session?.user.role === "admin"
  const params = request.nextUrl.searchParams

  const search = params.get("search")?.trim()
  const difficulty = params.get("difficulty")
  const level = params.get("level")
  const sourceType = params.get("source_type")
  const source = params.get("source")
  const topic = params.get("topic")
  const isPublished = params.get("is_published")
  const questionType = params.get("question_type")
  const limit = Math.min(Math.max(Number(params.get("limit") ?? "50"), 1), 100)
  const offset = Math.max(Number(params.get("offset") ?? "0"), 0)

  const supabase = createClient(await cookies())
  let query = supabase
    .from("questions")
    .select(
      "id, title, statement, topic, subtopic, difficulty, question_type, image_url, pdf_url, source, level, source_type, source_contest_id, source_past_paper_id, source_year, source_problem_number, is_published, created_by, created_at, updated_at",
      { count: "exact" },
    )
    .order("created_at", { ascending: false })

  if (!isAdmin) {
    query = query.eq("is_published", true)
  } else if (isPublished !== null) {
    query = query.eq("is_published", isPublished === "true")
  }

  if (search) {
    const safeSearch = search.replace(/[%,()]/g, " ").slice(0, 100)
    query = query.or(
      `title.ilike.%${safeSearch}%,statement.ilike.%${safeSearch}%,topic.ilike.%${safeSearch}%`,
    )
  }
  if (difficulty && difficulties.has(difficulty)) query = query.eq("difficulty", difficulty)
  if (level && levels.has(level)) query = query.in("level", [level, "BOTH"])
  if (sourceType && sourceTypes.has(sourceType)) query = query.eq("source_type", sourceType)
  if (questionType && questionTypes.has(mapDbQuestionType(questionType))) {
    // question_type filter uses DB values; map common frontend values if present
    const dbType = mapDbQuestionType(questionType)
    query = query.eq("question_type", dbType)
  }
  if (topic) query = query.eq("topic", topic)
  if (source) query = query.eq("source", source)

  const { data: questions, error, count } = await query.range(
    offset,
    offset + limit - 1,
  )
  if (error) {
    console.error("Error fetching questions:", error)
    return errorResponse("Sualları yükləmək olmadı.", 500)
  }

  // Only admins need answer keys for the question editor.
  const questionIds = (questions ?? []).map((q) => q.id)
  let choicesByQuestion: Record<string, unknown[]> = {}
  let solutionsByQuestion: Record<string, unknown> = {}

  if (questionIds.length > 0) {
    if (isAdmin) {
      const { data: choices } = await supabase
        .from("question_choices")
        .select("id, question_id, text, \"order\", created_at")
        .in("question_id", questionIds)
        .order("order", { ascending: true })
      let choiceKeys: { choice_id: string; is_correct: boolean }[] = []
      if (choices?.length) {
        const { data, error: choiceKeysError } = await createServiceClient()
          .from("question_choice_keys")
          .select("choice_id, is_correct")
          .in("choice_id", choices.map((choice) => choice.id))
        if (choiceKeysError) {
          console.error("Error fetching question choice keys:", choiceKeysError)
          return errorResponse("Cavab açarlarını yükləmək olmadı.", 500)
        }
        choiceKeys = data ?? []
      }
      const correctChoiceIds = new Set(
        choiceKeys.filter((key) => key.is_correct).map((key) => key.choice_id),
      )
      const { data: solutions } = await supabase
        .from("question_solutions")
        .select("id, question_id, correct_answer, accepted_answers, tolerance, math_grading_mode, solution, correct_choice_id")
        .in("question_id", questionIds)

      choicesByQuestion = (choices ?? []).reduce<Record<string, unknown[]>>(
        (acc, choice) => {
          acc[choice.question_id] = acc[choice.question_id] ?? []
          acc[choice.question_id].push({
            ...choice,
            is_correct: correctChoiceIds.has(choice.id),
          })
          return acc
        },
        {},
      )
      solutionsByQuestion = (solutions ?? []).reduce<Record<string, unknown>>(
        (acc, solution) => {
          acc[solution.question_id] = solution
          return acc
        },
        {},
      )
    } else {
      const { data: choices } = await supabase
        .from("question_choices")
        .select("id, question_id, text, \"order\", created_at")
        .in("question_id", questionIds)
        .order("order", { ascending: true })

      choicesByQuestion = (choices ?? []).reduce<Record<string, unknown[]>>(
        (acc, choice) => {
          acc[choice.question_id] = acc[choice.question_id] ?? []
          acc[choice.question_id].push(choice)
          return acc
        },
        {},
      )
    }
  }

  return NextResponse.json({
    data: (questions ?? []).map((question: QuestionRow) => ({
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
      choices: choicesByQuestion[question.id] ?? [],
      solution: solutionsByQuestion[question.id] ?? null,
    })),
    count: count ?? 0,
    hasMore: offset + limit < (count ?? 0),
  })
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return errorResponse("İcazə yoxdur.", 403)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse("Sorğu məlumatı düzgün deyil.", 400)
  }
  if (typeof body !== "object" || body === null) {
    return errorResponse("Sorğu məlumatı düzgün deyil.", 400)
  }

  const data = normalizeQuestion(body as Record<string, unknown>)

  if (!data.title || data.title.length > 120) {
    return errorResponse(
      "Məsələ başlığı 1-120 simvol olmalıdır.",
      400,
    )
  }
  if (!data.statement || data.statement.length > 20000) {
    return errorResponse("Məsələ mətnini daxil edin.", 400)
  }
  if (!data.topic || data.topic.length > 120) {
    return errorResponse("Mövzu tələb olunur.", 400)
  }
  if (!data.difficulty || !difficulties.has(data.difficulty)) {
    return errorResponse(
      "Qiylabilirlik səviyyəsi seçilməlidir.",
      400,
    )
  }
  if (!data.questionType) {
    return errorResponse("Sual növü seçilməlidir.", 400)
  }
  const dbType = mapDbQuestionType(data.questionType)
  if (!["multiple_choice", "written", "numerical", "mathematical"].includes(dbType)) {
    return errorResponse(
      "Sual tipi multiple_choice, written, numerical və ya mathematical olmalıdır.",
      400,
    )
  }
  if (dbType === "mathematical") {
    const acceptedExpressions = (data.acceptedAnswers ?? "")
      .split(/\r?\n/)
      .map((answer) => answer.trim())
      .filter(Boolean)
    if (
      !acceptedExpressions.length ||
      acceptedExpressions.some((answer) => answer.length > 2000 || !isMathExpressionValid(answer))
    ) {
      return errorResponse("Düzgün riyazi ifadələri daxil edin (hər sətirdə biri).", 400)
    }
    if (!["symbolic", "numeric"].includes(data.mathGradingMode ?? "")) {
      return errorResponse("Riyazi cavabın yoxlama üsulunu seçin.", 400)
    }
  }
  if (
    data.tolerance != null &&
    (!Number.isFinite(data.tolerance) || data.tolerance < 0 || data.tolerance > 1_000_000)
  ) {
    return errorResponse("Tolerans 0 və 1,000,000 arasında olmalıdır.", 400)
  }
  if (!data.level || !levels.has(data.level)) {
    return errorResponse("Kateqoriya (səviyyə) seçilməlidir.", 400)
  }
  if (data.sourceType && !sourceTypes.has(data.sourceType)) {
    return errorResponse("Mənbə növü düzgün deyil.", 400)
  }
  if (
    data.sourceYear != null &&
    (Number.isNaN(data.sourceYear) || data.sourceYear < 1900 || data.sourceYear > 2100)
  ) {
    return errorResponse("Mənbə ili 1900-2100 arasında olmalıdır.", 400)
  }

  const supabase = createClient(await cookies())

  // Pre-flight: confirm the admin profile exists.
  const { data: adminProfile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role")
    .eq("id", session.user.id)
    .eq("role", "admin")
    .maybeSingle()
  if (profileError) {
    console.error("Error checking admin profile:", profileError)
    return errorResponse("Profil yoxlanılarkən xəta baş verdi.", 500)
  }
  if (!adminProfile) {
    return errorResponse(
      "Admin profili tapılmadı. İstifadəçinin profiles səviyyəsi 'admin' olmalıdır.",
      403,
    )
  }

  const { data: question, error } = await supabase
    .from("questions")
    .insert({
      title: data.title,
      statement: data.statement,
      topic: data.topic,
      subtopic: data.subtopic,
      difficulty: data.difficulty,
      question_type: dbType,
      image_url: data.imageUrl,
      pdf_url: data.pdfUrl,
      source: data.source,
      level: data.level,
      source_type: data.sourceType || null,
      source_year: data.sourceYear,
      source_problem_number: data.sourceProblemNumber,
      is_published: data.isPublished,
      created_by: session.user.id,
    })
    .select()
    .single()

  if (error) {
    console.error("Error creating question:", error)
    const message =
      error.message && error.message.includes("row-level security")
        ? "Sualı yarada bilmədik: RLS icazəsi yoxdur. Admin profilinizi yoxlayın."
        : "Sual yaradılmadı."
    return errorResponse(message, 500)
  }
  if (!question) {
    return errorResponse("Sual yaradılmadı. Veritabanı cavab vermedi.", 500)
  }

  // Save answer choices and solution after the question exists.
  const questionId = question.id
  const choiceInputs = data.choices ?? []
  const isChoiceBased = dbType === "multiple_choice" || dbType === "multiple_select"

  if (isChoiceBased) {
    if (choiceInputs.length === 0) {
      return errorResponse(
        "Seçimli sual üçün ən azı bir cavab variantsı tələb olunur.",
        400,
      )
    }

    const { data: insertedChoices, error: choicesError } = await supabase
      .from("question_choices")
      .insert(
        choiceInputs.map((c, i) => ({
          question_id: questionId,
          text: c.text,
          order: typeof c.order === "number" ? c.order : i,
        })),
      )
      .select("id, order")
    if (choicesError) {
      console.error("Error saving question choices:", choicesError)
      return errorResponse("Cavab variantslarını saxlamaq olmadı.", 500)
    }

    const correctByOrder = new Map(
      choiceInputs.map((choice, index) => [
        typeof choice.order === "number" ? choice.order : index,
        choice.isCorrect === true,
      ]),
    )
    const correctChoiceIds = (insertedChoices ?? [])
      .filter((choice) => correctByOrder.get(choice.order) === true)
      .map((choice) => choice.id)
    if (
      correctChoiceIds.length === 0 ||
      (dbType === "multiple_choice" && correctChoiceIds.length !== 1)
    ) {
      return errorResponse(
        dbType === "multiple_choice"
          ? "Tək seçimli sualda dəqiq bir düzgün cavab seçin."
          : "Ən azı bir düzgün cavab seçin.",
        400,
      )
    }

    const { error: keysError } = await createServiceClient()
      .from("question_choice_keys")
      .insert(correctChoiceIds.map((choice_id) => ({ choice_id, is_correct: true })))
    if (keysError) {
      console.error("Error saving question choice keys:", keysError)
      return errorResponse("Cavab açarlarını saxlamaq olmadı.", 500)
    }

    const { error: solutionError } = await supabase
      .from("question_solutions")
      .insert({
        question_id: questionId,
        correct_answer: null,
        solution: data.solution || null,
        correct_choice_id: correctChoiceIds[0] ?? null,
        accepted_answers: null,
        tolerance: null,
        math_grading_mode: null,
      })
    if (solutionError) {
      console.error("Error saving question solution:", solutionError)
      return errorResponse("Sual cavab açarını saxlamaq olmadı.", 500)
    }
  } else {
    const { error: solutionError } = await supabase
      .from("question_solutions")
      .insert({
        question_id: questionId,
        correct_answer:
          dbType === "numerical" || dbType === "written" || dbType === "mathematical"
            ? data.acceptedAnswers ?? null
            : null,
        solution: data.solution || null,
        correct_choice_id: null,
        accepted_answers: data.acceptedAnswers ?? null,
        tolerance:
          dbType === "numerical" || dbType === "written" || dbType === "mathematical"
            ? data.tolerance ?? null
            : null,
        math_grading_mode: dbType === "mathematical" ? data.mathGradingMode : null,
      })
    if (solutionError) {
      console.error("Error saving question solution:", solutionError)
      return errorResponse("Sual cavab açarını saxlamaq olmadı.", 500)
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
    },
    { status: 201 },
  )
}

export async function PUT(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return errorResponse("İcazə yoxdur.", 403)
  }

  const params = request.nextUrl.searchParams
  const id = params.get("id")
  if (!id) {
    return errorResponse("Sual id-si tələb olunur.", 400)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errorResponse("Sorğu məlumatı düzgün deyil.", 400)
  }
  if (typeof body !== "object" || body === null) {
    return errorResponse("Sorğu məlumatı düzgün deyil.", 400)
  }

  const data = normalizeQuestion(body as Record<string, unknown>)

  if (!data.title || data.title.length > 120) {
    return errorResponse("Məsələ başlığı 1-120 simvol olmalıdır.", 400)
  }
  if (!data.statement || data.statement.length > 20000) {
    return errorResponse("Məsələ mətnini daxil edin.", 400)
  }
  if (!data.topic || data.topic.length > 120) {
    return errorResponse("Mövzu tələb olunur.", 400)
  }
  if (!data.difficulty || !difficulties.has(data.difficulty)) {
    return errorResponse("Qiylabilirlik səviyyəsi seçilməlidir.", 400)
  }
  if (!data.questionType) {
    return errorResponse("Sual növü seçilməlidir.", 400)
  }
  const dbType = mapDbQuestionType(data.questionType)
  if (!["multiple_choice", "written", "numerical", "mathematical"].includes(dbType)) {
    return errorResponse(
      "Sual tipi multiple_choice, written, numerical və ya mathematical olmalıdır.",
      400,
    )
  }
  if (dbType === "mathematical") {
    const acceptedExpressions = (data.acceptedAnswers ?? "")
      .split(/\r?\n/)
      .map((answer) => answer.trim())
      .filter(Boolean)
    if (
      !acceptedExpressions.length ||
      acceptedExpressions.some((answer) => answer.length > 2000 || !isMathExpressionValid(answer))
    ) {
      return errorResponse("Düzgün riyazi ifadələri daxil edin (hər sətirdə biri).", 400)
    }
    if (!["symbolic", "numeric"].includes(data.mathGradingMode ?? "")) {
      return errorResponse("Riyazi cavabın yoxlama üsulunu seçin.", 400)
    }
  }
  if (
    data.tolerance != null &&
    (!Number.isFinite(data.tolerance) || data.tolerance < 0 || data.tolerance > 1_000_000)
  ) {
    return errorResponse("Tolerans 0 və 1,000,000 arasında olmalıdır.", 400)
  }
  if (!data.level || !levels.has(data.level)) {
    return errorResponse("Kateqoriya (səviyyə) seçilməlidir.", 400)
  }
  if (data.sourceType && !sourceTypes.has(data.sourceType)) {
    return errorResponse("Mənbə növü düzgün deyil.", 400)
  }

  const supabase = createClient(await cookies())

  // Verify the question exists.
  const { data: existing, error: existingError } = await supabase
    .from("questions")
    .select("id")
    .eq("id", id)
    .maybeSingle()
  if (existingError) {
    console.error("Error checking question:", existingError)
    return errorResponse("Sualı yoxlamaq olmadı.", 500)
  }
  if (!existing) {
    return errorResponse("Sual tapılmadı.", 404)
  }

  const { data: question, error } = await supabase
    .from("questions")
    .update({
      title: data.title,
      statement: data.statement,
      topic: data.topic,
      subtopic: data.subtopic,
      difficulty: data.difficulty,
      question_type: dbType,
      image_url: data.imageUrl,
      pdf_url: data.pdfUrl,
      source: data.source,
      level: data.level,
      source_type: data.sourceType || null,
      source_year: data.sourceYear,
      source_problem_number: data.sourceProblemNumber,
      is_published: data.isPublished,
    })
    .eq("id", id)
    .select()
    .single()

  if (error) {
    console.error("Error updating question:", error)
    return errorResponse("Sual yeniləmə olmadı.", 500)
  }

  // Replace answer choices and solution for choice-based questions.
  const isChoiceBased = dbType === "multiple_choice" || dbType === "multiple_select"
  const choiceInputs = data.choices ?? []

  if (isChoiceBased) {
    if (choiceInputs.length === 0) {
      return errorResponse(
        "Seçimli sual üçün ən azı bir cavab variantsı tələb olunur.",
        400,
      )
    }

    // Delete existing choices and solutions, then re-insert.
    const { data: previousChoices } = await supabase
      .from("question_choices")
      .select("id")
      .eq("question_id", id)
    await createServiceClient()
      .from("question_choice_keys")
      .delete()
      .in("choice_id", (previousChoices ?? []).map((choice) => choice.id))
    await supabase.from("question_choices").delete().eq("question_id", id)
    await supabase.from("question_solutions").delete().eq("question_id", id)

    const { data: insertedChoices, error: choicesError } = await supabase
      .from("question_choices")
      .insert(
        choiceInputs.map((c, i) => ({
          question_id: id,
          text: c.text,
          order: typeof c.order === "number" ? c.order : i,
        })),
      )
      .select("id, order")
    if (choicesError) {
      console.error("Error saving question choices:", choicesError)
      return errorResponse("Cavab variantslarını saxlamaq olmadı.", 500)
    }

    const correctByOrder = new Map(
      choiceInputs.map((choice, index) => [
        typeof choice.order === "number" ? choice.order : index,
        choice.isCorrect === true,
      ]),
    )
    const correctChoiceIds = (insertedChoices ?? [])
      .filter((choice) => correctByOrder.get(choice.order) === true)
      .map((choice) => choice.id)
    if (
      correctChoiceIds.length === 0 ||
      (dbType === "multiple_choice" && correctChoiceIds.length !== 1)
    ) {
      return errorResponse(
        dbType === "multiple_choice"
          ? "Tək seçimli sualda dəqiq bir düzgün cavab seçin."
          : "Ən azı bir düzgün cavab seçin.",
        400,
      )
    }
    const { error: keysError } = await createServiceClient()
      .from("question_choice_keys")
      .insert(correctChoiceIds.map((choice_id) => ({ choice_id, is_correct: true })))
    if (keysError) {
      console.error("Error saving updated question choice keys:", keysError)
      return errorResponse("Cavab açarlarını saxlamaq olmadı.", 500)
    }

    const { error: solutionError } = await supabase
      .from("question_solutions")
      .insert({
        question_id: id,
        correct_answer: null,
        solution: data.solution || null,
        correct_choice_id: correctChoiceIds[0] ?? null,
        accepted_answers: null,
        tolerance: null,
        math_grading_mode: null,
      })
    if (solutionError) {
      console.error("Error saving question solution:", solutionError)
      return errorResponse("Sual cavab açarını saxlamaq olmadı.", 500)
    }
  } else {
    const { data: previousChoices } = await supabase
      .from("question_choices")
      .select("id")
      .eq("question_id", id)
    await createServiceClient()
      .from("question_choice_keys")
      .delete()
      .in("choice_id", (previousChoices ?? []).map((choice) => choice.id))
    await supabase.from("question_choices").delete().eq("question_id", id)
    await supabase.from("question_solutions").delete().eq("question_id", id)

    const { error: solutionError } = await supabase
      .from("question_solutions")
      .insert({
        question_id: id,
        correct_answer:
          dbType === "numerical" || dbType === "written" || dbType === "mathematical"
            ? data.acceptedAnswers ?? null
            : null,
        solution: data.solution || null,
        correct_choice_id: null,
        accepted_answers: data.acceptedAnswers ?? null,
        tolerance:
          dbType === "numerical" || dbType === "written" || dbType === "mathematical"
            ? data.tolerance ?? null
            : null,
        math_grading_mode: dbType === "mathematical" ? data.mathGradingMode : null,
      })
    if (solutionError) {
      console.error("Error saving question solution:", solutionError)
      return errorResponse("Sual cavab açarını saxlamaq olmadı.", 500)
    }
  }

  return NextResponse.json(question)
}

export async function DELETE(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return errorResponse("İcazə yoxdur.", 403)
  }

  const params = request.nextUrl.searchParams
  const id = params.get("id")
  if (!id) {
    return errorResponse("Sual id-si tələb olunur.", 400)
  }

  const supabase = createClient(await cookies())
  const { error } = await supabase.from("questions").delete().eq("id", id)
  if (error) {
    console.error("Error deleting question:", error)
    return errorResponse("Sual silinmə olmadı.", 500)
  }

  return NextResponse.json({ ok: true })
}
