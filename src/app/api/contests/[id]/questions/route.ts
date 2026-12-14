import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"
import { isMathExpressionValid } from "@/lib/math-expression-grading"

type RouteContext = { params: Promise<{ id: string }> }

function getRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id: contestId } = await params
  const supabase = createClient(await cookies())
  const { data: questions, error } = await supabase
    .from("contest_questions")
    .select(
      'id, question_id, starting_xp, points, "order", submission_type, include_in_problemset, require_solution_images, max_solution_images, max_solution_image_bytes, grading_rubric, question:questions(id, title, statement, image_url, question_type, question_solutions(question_id, correct_answer, accepted_answers, tolerance, math_grading_mode))',
    )
    .eq("contest_id", contestId)
    .order("order", { ascending: true })

  if (error) {
    console.error("Error fetching contest questions:", error)
    return NextResponse.json({ error: "Kontest suallarını yükləmək olmadı." }, { status: 500 })
  }
  if (!questions?.length) return NextResponse.json([])

  const questionIds = questions.map((question) => question.question_id)
  const { data: choices, error: choicesError } = await supabase
    .from("contest_question_choices")
    .select("id, contest_id, question_id, text, order")
    .eq("contest_id", contestId)
    .in("question_id", questionIds)
    .order("order", { ascending: true })
  if (choicesError) {
    console.error("Error fetching contest choices:", choicesError)
    return NextResponse.json({ error: "Cavab variantlarını yükləmək olmadı." }, { status: 500 })
  }
  let choiceKeys: { choice_id: string; is_correct: boolean }[] = []
  if (choices?.length) {
    const { data, error: choiceKeysError } = await createServiceClient()
      .from("contest_question_choice_keys")
      .select("choice_id, is_correct")
      .in("choice_id", choices.map((choice) => choice.id))
    if (choiceKeysError) {
      console.error("Error fetching contest choice keys:", choiceKeysError)
      return NextResponse.json({ error: "Cavab açarlarını yükləmək olmadı." }, { status: 500 })
    }
    choiceKeys = data ?? []
  }
  const correctChoiceIds = new Set(
    choiceKeys.filter((key) => key.is_correct).map((key) => key.choice_id),
  )
  const { data: problemsetChoices, error: problemsetChoicesError } = await supabase
    .from("question_choices")
    .select("id, question_id, text, order")
    .in("question_id", questionIds)
    .order("order", { ascending: true })
  if (problemsetChoicesError) {
    console.error("Error fetching Problemset choices:", problemsetChoicesError)
    return NextResponse.json(    { error: "Məsələ toplusu cavab variantlarını yükləmək olmadı." }, { status: 500 })
  }
  let problemsetChoiceKeys: { choice_id: string; is_correct: boolean }[] = []
  if (problemsetChoices?.length) {
    const { data, error: problemsetChoiceKeysError } = await createServiceClient()
      .from("question_choice_keys")
      .select("choice_id, is_correct")
      .in("choice_id", problemsetChoices.map((choice) => choice.id))
    if (problemsetChoiceKeysError) {
      console.error("Error fetching Problemset choice keys:", problemsetChoiceKeysError)
      return NextResponse.json(      { error: "Məsələ toplusu cavab açarlarını yükləmək olmadı." }, { status: 500 })
    }
    problemsetChoiceKeys = data ?? []
  }
  const correctProblemsetChoiceIds = new Set(
    problemsetChoiceKeys.filter((key) => key.is_correct).map((key) => key.choice_id),
  )
  const { data: answerKeys, error: answerKeysError } = await createServiceClient()
    .from("contest_question_answer_keys")
    .select("question_id, accepted_answers, tolerance, math_grading_mode")
    .eq("contest_id", contestId)
  if (answerKeysError) {
    console.error("Error fetching contest answer keys:", answerKeysError)
    return NextResponse.json({ error: "Kontest cavab açarlarını yükləmək olmadı." }, { status: 500 })
  }
  const answerKeyByQuestion = new Map(
    (answerKeys ?? []).map((answerKey) => [answerKey.question_id, answerKey]),
  )
  const { data: submissions, error: submissionsError } = await supabase
    .from("contest_submissions")
    .select("question_id, is_correct")
    .in("question_id", questionIds)
  if (submissionsError) {
    console.error("Error fetching contest submissions:", submissionsError)
    return NextResponse.json(
      { error: "Kontest cavab tarixçəsini yükləmək olmadı." },
      { status: 500 },
    )
  }

  const counts = new Map<string, { solves: number; submissions: number }>()
  for (const questionId of questionIds) {
    counts.set(questionId, { solves: 0, submissions: 0 })
  }
  for (const submission of submissions ?? []) {
    const count = counts.get(submission.question_id)
    if (!count) continue
    count.submissions += 1
    if (submission.is_correct) count.solves += 1
  }

  return NextResponse.json(
    questions.map((link) => {
      const question = getRelation(link.question)
      const solution = getRelation(question?.question_solutions)
      const count = counts.get(link.question_id) ?? { solves: 0, submissions: 0 }
      return {
        id: link.question_id,
        title: question?.title ?? "",
        statement: question?.statement ?? "",
        imageUrl: question?.image_url ?? null,
        problemsetAnswerType: question?.question_type ?? "written",
        problemsetMathGradingMode: solution?.math_grading_mode ?? "symbolic",
        startingXp: link.starting_xp,
        acceptedAnswers:
          solution?.accepted_answers || solution?.correct_answer || "",
        contestAcceptedAnswers:
          answerKeyByQuestion.get(link.question_id)?.accepted_answers ?? "",
        contestTolerance: answerKeyByQuestion.get(link.question_id)?.tolerance ?? null,
        contestMathGradingMode: answerKeyByQuestion.get(link.question_id)?.math_grading_mode ?? "symbolic",
        tolerance: solution?.tolerance ?? null,
        order: link.order,
        points: link.points,
        submissionType: link.submission_type,
        includeInProblemset: link.include_in_problemset,
        requireSolutionImages: link.require_solution_images,
        maxSolutionImages: link.max_solution_images,
        maxSolutionImageBytes: link.max_solution_image_bytes,
        choices: (choices ?? [])
          .filter((choice) => choice.question_id === link.question_id)
          .map((choice) => ({
            id: choice.id,
            text: choice.text,
            order: choice.order,
            isCorrect: correctChoiceIds.has(choice.id),
          })),
        problemsetChoices: (problemsetChoices ?? [])
          .filter((choice) => choice.question_id === link.question_id)
          .map((choice) => ({
            id: choice.id,
            text: choice.text,
            order: choice.order,
            isCorrect: correctProblemsetChoiceIds.has(choice.id),
          })),
        gradingRubric: Array.isArray(link.grading_rubric) ? link.grading_rubric : [],
        _count: { solves: count.solves, submissions: count.submissions },
      }
    }),
  )
}

async function saveContestQuestion(
  request: NextRequest,
  { params }: RouteContext,
  isUpdate: boolean,
) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id: contestId } = await params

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

  const existingQuestionId =
    typeof data.question_id === "string" ? data.question_id : null
  const editingQuestionId =
    typeof data.editingQuestionId === "string" ? data.editingQuestionId : null
  if (
    (isUpdate && (!editingQuestionId || existingQuestionId)) ||
    (!isUpdate && editingQuestionId)
  ) {
    return NextResponse.json({ error: "Redaktə ediləcək sual düzgün göstərilməyib." }, { status: 400 })
  }
  const title = typeof data.title === "string" ? data.title.trim() : ""
  const statement = typeof data.statement === "string" ? data.statement.trim() : ""
  const acceptedAnswers =
    typeof data.acceptedAnswers === "string"
      ? data.acceptedAnswers.split("\n").map((answer) => answer.trim()).filter(Boolean)
      : []
  const contestAcceptedAnswers =
    typeof data.contestAcceptedAnswers === "string"
      ? data.contestAcceptedAnswers.split(/\r?\n/).map((answer) => answer.trim()).filter(Boolean)
      : acceptedAnswers
  const rawChoices = Array.isArray(data.choices) ? data.choices : []
  const choices = rawChoices.filter(
    (choice): choice is { text: string; isCorrect: boolean } =>
      typeof choice === "object" &&
      choice !== null &&
      "text" in choice &&
      typeof choice.text === "string" &&
      "isCorrect" in choice &&
      typeof choice.isCorrect === "boolean",
  ).map((choice) => ({ text: choice.text.trim(), isCorrect: choice.isCorrect }))
  const rawProblemsetChoices = Array.isArray(data.problemsetChoices)
    ? data.problemsetChoices
    : rawChoices
  const startingXp = Number(data.startingXp)
  const tolerance =
    data.tolerance === "" || data.tolerance == null ? null : Number(data.tolerance)
  const contestToleranceValue =
    data.contestTolerance === undefined ? data.tolerance : data.contestTolerance
  const contestTolerance =
    contestToleranceValue === "" || contestToleranceValue == null
      ? null
      : Number(contestToleranceValue)
  const contestMathGradingMode =
    typeof data.contestMathGradingMode === "string" ? data.contestMathGradingMode : ""
  const problemsetMathGradingMode =
    typeof data.problemsetMathGradingMode === "string"
      ? data.problemsetMathGradingMode
      : contestMathGradingMode
  const imageUrl =
    typeof data.imageUrl === "string" && data.imageUrl ? data.imageUrl : null
  const topic =
    typeof data.topic === "string" ? data.topic.trim() || "Contest" : "Contest"
  const difficulty =
    typeof data.difficulty === "string" &&
      ["easy", "medium", "hard"].includes(data.difficulty)
      ? data.difficulty
      : "medium"
  const submissionType =
    typeof data.submissionType === "string" &&
      ["multiple_choice", "multiple_select", "open_answer", "math_expression", "solution_required"].includes(data.submissionType)
      ? data.submissionType
      : "open_answer"
  const requestedProblemsetAnswerType =
    typeof data.problemsetAnswerType === "string" &&
      ["multiple_choice", "multiple_select", "written", "numerical", "mathematical"].includes(data.problemsetAnswerType)
      ? data.problemsetAnswerType
      : typeof data.question_type === "string" &&
          ["multiple_choice", "multiple_select", "written", "numerical", "mathematical"].includes(data.question_type)
        ? data.question_type
        : "written"
  const questionType =
    submissionType === "solution_required"
      ? requestedProblemsetAnswerType
      : submissionType === "open_answer"
        ? "written"
        : submissionType === "math_expression"
          ? "mathematical"
        : submissionType
  const problemsetChoices = (
    submissionType === "solution_required" ? rawProblemsetChoices : choices
  ).filter(
    (choice): choice is { text: string; isCorrect: boolean } =>
      typeof choice === "object" &&
      choice !== null &&
      "text" in choice &&
      typeof choice.text === "string" &&
      "isCorrect" in choice &&
      typeof choice.isCorrect === "boolean",
  ).map((choice) => ({ text: choice.text.trim(), isCorrect: choice.isCorrect }))
  const problemsetAcceptedAnswers =
    submissionType === "open_answer"
      ? contestAcceptedAnswers
      : submissionType === "math_expression"
        ? acceptedAnswers.length ? acceptedAnswers : contestAcceptedAnswers
        : acceptedAnswers
  const problemsetTolerance =
    submissionType === "open_answer" ? contestTolerance : tolerance
  const includeInProblemset = data.includeInProblemset !== false
  const requireSolutionImages = data.requireSolutionImages !== false
  const maxSolutionImages = data.maxSolutionImages == null ? 5 : Number(data.maxSolutionImages)
  const maxSolutionImageBytes =
    data.maxSolutionImageBytes == null ? 5242880 : Number(data.maxSolutionImageBytes)
  const submittedRubric = Array.isArray(data.gradingRubric) ? data.gradingRubric : []
  const rubric =
    submissionType === "solution_required"
      ? submittedRubric.length > 0
        ? submittedRubric
        : [{ criterion: "Həll balı", points: startingXp }]
      : []
  const rubricIsValid = rubric.every(
    (item) =>
      typeof item === "object" &&
      item !== null &&
      "criterion" in item &&
      typeof item.criterion === "string" &&
      item.criterion.trim().length > 0 &&
      item.criterion.trim().length <= 250 &&
      "points" in item &&
      typeof item.points === "number" &&
      Number.isInteger(item.points) &&
      item.points >= 0 &&
      item.points <= startingXp,
  )
  const rubricTotal = rubric.reduce((total, item) => {
    if (typeof item !== "object" || item === null || !("points" in item)) return Number.NaN
    const points = Number(item.points)
    return typeof points === "number" && Number.isFinite(points) ? total + points : Number.NaN
  }, 0)
  const source =
    typeof data.source === "string" ? data.source.trim() || null : null
  const level =
    typeof data.level === "string" &&
      ["JUNIOR", "SENIOR", "BOTH"].includes(data.level)
      ? data.level
      : null
  const sourceType =
    typeof data.source_type === "string" &&
      ["original", "contest", "past_paper"].includes(data.source_type)
      ? data.source_type
      : null
  const sourceContestId =
    typeof data.source_contest_id === "string" ? data.source_contest_id : null
  const sourcePastPaperId =
    typeof data.source_past_paper_id === "string" ? data.source_past_paper_id : null
  const sourceYear =
    data.source_year != null ? Number(data.source_year) : null
  const sourceProblemNumber =
    typeof data.source_problem_number === "string"
      ? data.source_problem_number.trim() || null
      : null

  // Either attach an existing question (question_id) or create a new one (title + statement).
  if (!existingQuestionId && !editingQuestionId && (!title || title.length > 120 || !statement || statement.length > 20000)) {
    return NextResponse.json(
      { error: "Mövcud sual ID-si və ya yeni sual başlığı (1-120) və mətn (≤20000) tələb olunur." },
      { status: 400 },
    )
  }
  if (!Number.isInteger(startingXp) || startingXp < 1 || startingXp > 100000) {
    return NextResponse.json(
      { error: "Başlanğıc XP 1-100000 arasında olmalıdır." },
      { status: 400 },
    )
  }
  if (
    !Number.isInteger(maxSolutionImages) ||
    maxSolutionImages < 1 ||
    maxSolutionImages > 10
  ) {
    return NextResponse.json({ error: "Şəkil sayı 1-10 arasında olmalıdır." }, { status: 400 })
  }
  if (
    !Number.isInteger(maxSolutionImageBytes) ||
    maxSolutionImageBytes < 524288 ||
    maxSolutionImageBytes > 10485760
  ) {
    return NextResponse.json({ error: "Hər şəkil 0.5-10 MB arasında olmalıdır." }, { status: 400 })
  }
  if (
    submissionType === "solution_required" &&
    (!rubric.length || !rubricIsValid || !Number.isFinite(rubricTotal) || rubricTotal !== startingXp)
  ) {
    return NextResponse.json(
      { error: "Rubrika meyarlarının balları tam olmalı və cəmi sualın maksimum balına bərabər olmalıdır." },
      { status: 400 },
    )
  }
  if (
    (submissionType === "multiple_choice" || submissionType === "multiple_select") &&
    (!choices.length ||
      choices.some((choice) => !choice.text || choice.text.length > 1000) ||
      choices.filter((choice) => choice.isCorrect).length === 0 ||
      (submissionType === "multiple_choice" &&
        choices.filter((choice) => choice.isCorrect).length !== 1))
  ) {
    return NextResponse.json(
      { error: submissionType === "multiple_choice"
        ? "Tək seçimli sualda dəqiq bir düzgün variant daxil edin."
        : "Çoxseçimli sualda ən azı bir düzgün variant daxil edin." },
      { status: 400 },
    )
  }
  if (
    (questionType === "multiple_choice" || questionType === "multiple_select") &&
    includeInProblemset &&
    (!problemsetChoices.length ||
      problemsetChoices.some((choice) => !choice.text || choice.text.length > 1000) ||
      problemsetChoices.filter((choice) => choice.isCorrect).length === 0 ||
      (questionType === "multiple_choice" &&
        problemsetChoices.filter((choice) => choice.isCorrect).length !== 1))
  ) {
    return NextResponse.json(
      { error: "Məsələ toplusu seçim formatı üçün cavab variantlarını və düzgün cavabları tamamlayın." },
      { status: 400 },
    )
  }
  if (
    submissionType === "open_answer" &&
    (
      contestAcceptedAnswers.length === 0 ||
      contestAcceptedAnswers.some((answer) => answer.length > 200)
    )
  ) {
    return NextResponse.json(
      { error: "Açıq cavab tipli kontest sualı üçün düzgün cavabları hər sətirdə daxil edin." },
      { status: 400 },
    )
  }
  if (
    submissionType === "math_expression" &&
    (
      contestAcceptedAnswers.length === 0 ||
      contestAcceptedAnswers.some((answer) => answer.length > 2000 || !isMathExpressionValid(answer)) ||
      !["symbolic", "numeric"].includes(contestMathGradingMode)
    )
  ) {
    return NextResponse.json(
      { error: "Düzgün kontest riyazi ifadələrini daxil edin və yoxlama üsulunu seçin." },
      { status: 400 },
    )
  }
  if (existingQuestionId && acceptedAnswers.length > 0) {
    return NextResponse.json(
      { error: "Mövcud suala cavab açarı verilmir; cavab açarı hərtəşə sual yaratarkən təyin olunur." },
      { status: 400 },
    )
  }
  if (
    !existingQuestionId &&
    (questionType === "written" || questionType === "numerical") &&
    includeInProblemset
  ) {
    if (
      problemsetAcceptedAnswers.length === 0 ||
      problemsetAcceptedAnswers.some((answer) => answer.length > 200)
    ) {
      return NextResponse.json(
        { error: "Ən azı bir düzgün cavab daxil edin (hər sətirdə bir cavab)." },
        { status: 400 },
      )
    }
  }
  if (
    tolerance !== null &&
    (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1000000)
  ) {
    return NextResponse.json(
      { error: "Rəqəmsal dəqiqlik 0 və ya daha böyük olmalıdır." },
      { status: 400 },
    )
  }
  if (
    contestTolerance !== null &&
    (!Number.isFinite(contestTolerance) || contestTolerance < 0 || contestTolerance > 1000000)
  ) {
    return NextResponse.json(
      { error: "Kontest cavabı üçün rəqəmsal dəqiqlik 0 və ya daha böyük olmalıdır." },
      { status: 400 },
    )
  }
  if (
    questionType === "mathematical" &&
    includeInProblemset &&
    (
      problemsetAcceptedAnswers.length === 0 ||
      problemsetAcceptedAnswers.some((answer) => answer.length > 2000 || !isMathExpressionValid(answer)) ||
      !["symbolic", "numeric"].includes(problemsetMathGradingMode)
    )
  ) {
    return NextResponse.json(
      { error: "Düzgün riyazi ifadələri daxil edin və yoxlama üsulunu seçin." },
      { status: 400 },
    )
  }
  if (imageUrl && !/^\/api\/community-images\/[\da-f-]{36}\.(?:jpg|png|webp)$/i.test(imageUrl)) {
    return NextResponse.json({ error: "Sual şəkli etibarlı deyil." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: contest, error: contestError } = await supabase
    .from("contests")
    .select("id, status, publish_to_problemset")
    .eq("id", contestId)
    .maybeSingle()
  if (contestError) {
    console.error("Error checking contest:", contestError)
    return NextResponse.json({ error: "Kontesti yoxlamaq olmadı." }, { status: 500 })
  }
  if (!contest) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  if (
    contest.publish_to_problemset &&
    includeInProblemset &&
    (questionType === "written" || questionType === "numerical") &&
    (problemsetAcceptedAnswers.length === 0 ||
      problemsetAcceptedAnswers.some((answer) => answer.length > 200))
  ) {
    return NextResponse.json(
      { error: "Məsələ toplusu nəşri aktivdir. Əl ilə qiymətləndirilən sual üçün ayrıca Məsələ toplusu cavab açarı daxil edin." },
      { status: 400 },
    )
  }
  if (contest.status !== "DRAFT") {
    return NextResponse.json(
      { error: "Sualları dəyişmək üçün kontesti əvvəlcə layihə vəziyyətinə qaytarın." },
      { status: 409 },
    )
  }

  const { data: existingQuestions, error: orderError } = await supabase
    .from("contest_questions")
    .select("question_id, order")
    .eq("contest_id", contestId)
  if (orderError) {
    console.error("Error checking contest question order:", orderError)
    return NextResponse.json(
      { error: "Kontest suallarını yoxlamaq olmadı." },
      { status: 500 },
    )
  }
  const currentQuestion = editingQuestionId
    ? (existingQuestions ?? []).find((item) => item.question_id === editingQuestionId)
    : null
  if (editingQuestionId && !currentQuestion) {
    return NextResponse.json({ error: "Kontest sualı tapılmadı." }, { status: 404 })
  }
  const order = currentQuestion?.order ??
    (Math.max(-1, ...(existingQuestions ?? []).map((item) => item.order)) + 1)

  let questionId: string
  let questionTitle: string

  if (editingQuestionId) {
    questionId = editingQuestionId
    const { data: updatedQuestion, error: updateQuestionError } = await supabase
      .from("questions")
      .update({
        title,
        statement,
        topic,
        difficulty,
        question_type: questionType,
        image_url: imageUrl,
        source: source || "Contest",
        level: level ?? null,
        source_type: sourceType ?? "contest",
        source_contest_id: sourceContestId ?? contestId,
        source_past_paper_id: sourcePastPaperId,
        source_year: sourceYear,
        source_problem_number: sourceProblemNumber,
        updated_at: new Date().toISOString(),
      })
      .eq("id", questionId)
      .select("id, title")
      .maybeSingle()
    if (updateQuestionError) {
      console.error("Error updating contest question:", updateQuestionError)
      return NextResponse.json({ error: "Kontest sualını yeniləmək olmadı." }, { status: 500 })
    }
    if (!updatedQuestion) return NextResponse.json({ error: "Sual tapılmadı." }, { status: 404 })
    questionTitle = updatedQuestion.title
  } else if (existingQuestionId) {
    // Attach an existing question to this contest.
    const { data: existingQ, error: qError } = await supabase
      .from("questions")
      .select("id, title")
      .eq("id", existingQuestionId)
      .maybeSingle()
    if (qError) {
      console.error("Error checking existing question:", qError)
      return NextResponse.json({ error: "Sualı yoxlamaq olmadı." }, { status: 500 })
    }
    if (!existingQ) {
      return NextResponse.json({ error: "Sual tapılmadı." }, { status: 404 })
    }
    questionId = existingQuestionId
    questionTitle = existingQ.title

    // Optionally refresh source attribution fields on the existing question.
    const updateFields: Record<string, unknown> = {}
    if (level) updateFields.level = level
    if (sourceType) updateFields.source_type = sourceType
    if (sourceContestId) updateFields.source_contest_id = sourceContestId
    if (sourcePastPaperId) updateFields.source_past_paper_id = sourcePastPaperId
    if (sourceYear != null) updateFields.source_year = sourceYear
    if (sourceProblemNumber) updateFields.source_problem_number = sourceProblemNumber
    if (Object.keys(updateFields).length > 0) {
      updateFields.updated_at = new Date().toISOString()
      const { error: updError } = await supabase
        .from("questions")
        .update(updateFields)
        .eq("id", questionId)
      if (updError) {
        console.error("Error updating existing question source fields:", updError)
        return NextResponse.json(
          { error: "Sual mənbə sahələrini yeniləmək olmadı." },
          { status: 500 },
        )
      }
    }
  } else {
    // Create a new question for this contest.
    const { data: question, error: questionError } = await supabase
      .from("questions")
      .insert({
        title,
        statement,
        topic,
        difficulty,
        question_type: questionType,
        image_url: imageUrl,
        is_published: false,
        source: source || "Contest",
        level: level ?? null,
        source_type: sourceType ?? "contest",
        source_contest_id: sourceContestId ?? contestId,
        source_past_paper_id: sourcePastPaperId,
        source_year: sourceYear,
        source_problem_number: sourceProblemNumber,
        created_by: session.user.id,
      })
      .select("id, title")
      .single()
    if (questionError) {
      console.error("Error creating contest question:", questionError)
      return NextResponse.json({ error: "Kontest sualını yaratmaq olmadı." }, { status: 500 })
    }
    questionId = question.id
    questionTitle = question.title
  }

  if (!existingQuestionId) {
    if (editingQuestionId) {
      const { error: clearCorrectChoiceError } = await supabase
        .from("question_solutions")
        .update({ correct_choice_id: null })
        .eq("question_id", questionId)
      if (clearCorrectChoiceError) {
        console.error("Error preparing Problemset answer update:", clearCorrectChoiceError)
        return NextResponse.json(        { error: "Məsələ toplusu cavabını yeniləmək olmadı." }, { status: 500 })
      }
      const { error: deleteProblemsetChoicesError } = await supabase
        .from("question_choices")
        .delete()
        .eq("question_id", questionId)
      if (deleteProblemsetChoicesError) {
        console.error("Error replacing Problemset choices:", deleteProblemsetChoicesError)
        return NextResponse.json(        { error: "Məsələ toplusu variantlarını yeniləmək olmadı." }, { status: 500 })
      }
    }

    const { data: insertedProblemsetChoices, error: problemsetChoicesError } =
      problemsetChoices.length > 0
        ? await supabase
            .from("question_choices")
            .insert(
              problemsetChoices.map((choice, index) => ({
                question_id: questionId,
                text: choice.text,
                order: index,
              })),
            )
            .select("id, order")
        : { data: [], error: null }
    if (problemsetChoicesError) {
      if (!editingQuestionId) {
        const { error: cleanupError } = await supabase
          .from("questions")
          .delete()
          .eq("id", questionId)
        if (cleanupError) console.error("Failed to clean up incomplete contest question:", cleanupError)
      }
      console.error("Error saving Problemset choices for contest question:", problemsetChoicesError)
      return NextResponse.json(      { error: "Məsələ toplusu variantlarını saxlamaq olmadı." }, { status: 500 })
    }
    const correctProblemsetChoiceIds = (insertedProblemsetChoices ?? [])
      .filter((choice) => problemsetChoices[choice.order]?.isCorrect)
      .map((choice) => choice.id)
    if (correctProblemsetChoiceIds.length > 0) {
      const { error: keyError } = await createServiceClient()
        .from("question_choice_keys")
        .insert(correctProblemsetChoiceIds.map((choice_id) => ({
          choice_id,
          is_correct: true,
        })))
      if (keyError) {
        console.error("Error saving Problemset choice keys:", keyError)
        return NextResponse.json(        { error: "Məsələ toplusu cavab açarını saxlamaq olmadı." }, { status: 500 })
      }
    }
    const { error: solutionError } = await supabase
      .from("question_solutions")
      .upsert(
        {
          question_id: questionId,
          correct_answer: problemsetAcceptedAnswers[0] ?? null,
          accepted_answers: problemsetAcceptedAnswers.length
            ? problemsetAcceptedAnswers.join("\n")
            : null,
          tolerance: problemsetTolerance,
          math_grading_mode: questionType === "mathematical" ? problemsetMathGradingMode : null,
          correct_choice_id: correctProblemsetChoiceIds[0] ?? null,
        },
        { onConflict: "question_id" },
      )
    if (solutionError) {
      console.error("Error saving contest question solution:", solutionError)
      return NextResponse.json({ error: "Sualın cavabını saxlamaq olmadı." }, { status: 500 })
    }
  }

  const linkData = {
    points: startingXp,
    starting_xp: startingXp,
    submission_type: submissionType,
    include_in_problemset: includeInProblemset,
    require_solution_images: requireSolutionImages,
    max_solution_images: maxSolutionImages,
    max_solution_image_bytes: maxSolutionImageBytes,
    grading_rubric: rubric,
  }
  const { error: linkError } = editingQuestionId
    ? await supabase
        .from("contest_questions")
        .update(linkData)
        .eq("contest_id", contestId)
        .eq("question_id", questionId)
    : await supabase.from("contest_questions").insert({
        contest_id: contestId,
        question_id: questionId,
        ...linkData,
        order,
      })
  if (linkError) {
    if (!existingQuestionId && !editingQuestionId) {
      const { error: cleanupError } = await supabase
        .from("questions")
        .delete()
        .eq("id", questionId)
      if (cleanupError)
        console.error("Failed to clean up unlinked contest question:", cleanupError)
    }
    if (linkError.code === "23505") {
      return NextResponse.json(
        { error: "Sual sırası artıq istifadə olunur. Yenidən cəhd edin." },
        { status: 409 },
      )
    }
    console.error("Error linking contest question:", linkError)
    return NextResponse.json({ error: "Sualı kontestə əlavə etmək olmadı." }, { status: 500 })
  }

  const cleanupQuestionSetup = async () => {
    if (editingQuestionId) return
    const { error: unlinkError } = await supabase
      .from("contest_questions")
      .delete()
      .eq("contest_id", contestId)
      .eq("question_id", questionId)
    if (unlinkError) console.error("Failed to remove incomplete contest question link:", unlinkError)
    if (!existingQuestionId) {
      const { error: cleanupError } = await supabase
        .from("questions")
        .delete()
        .eq("id", questionId)
      if (cleanupError) console.error("Failed to clean up incomplete contest question:", cleanupError)
    }
  }

  if (editingQuestionId) {
    const { error: deleteChoicesError } = await supabase
      .from("contest_question_choices")
      .delete()
      .eq("contest_id", contestId)
      .eq("question_id", questionId)
    if (deleteChoicesError) {
      console.error("Error replacing contest choices:", deleteChoicesError)
      return NextResponse.json({ error: "Kontest cavab variantlarını yeniləmək olmadı." }, { status: 500 })
    }
    const { error: deleteAnswerKeyError } = await createServiceClient()
      .from("contest_question_answer_keys")
      .delete()
      .eq("contest_id", contestId)
      .eq("question_id", questionId)
    if (deleteAnswerKeyError) {
      console.error("Error replacing contest answer key:", deleteAnswerKeyError)
      return NextResponse.json({ error: "Kontest cavab açarını yeniləmək olmadı." }, { status: 500 })
    }
  }

  if (submissionType === "multiple_choice" || submissionType === "multiple_select") {
    const { data: insertedChoices, error: choicesInsertError } = await supabase
      .from("contest_question_choices")
      .insert(choices.map((choice, index) => ({
        contest_id: contestId,
        question_id: questionId,
        text: choice.text,
        order: index,
      })))
      .select("id, order")
    if (choicesInsertError) {
      console.error("Error saving contest choices:", choicesInsertError)
      await cleanupQuestionSetup()
      return NextResponse.json({ error: "Kontest cavab variantlarını saxlamaq olmadı." }, { status: 500 })
    }
    const correctChoiceIds = (insertedChoices ?? [])
      .filter((choice) => choices[choice.order]?.isCorrect)
      .map((choice) => choice.id)
    const { error: choiceKeysError } = await createServiceClient()
      .from("contest_question_choice_keys")
      .insert(correctChoiceIds.map((choice_id) => ({ choice_id, is_correct: true })))
    if (choiceKeysError) {
      console.error("Error saving contest choice keys:", choiceKeysError)
      await cleanupQuestionSetup()
      return NextResponse.json({ error: "Kontest cavab açarlarını saxlamaq olmadı." }, { status: 500 })
    }
  }

  if (submissionType === "open_answer" || submissionType === "math_expression") {
    const { error: answerKeyError } = await createServiceClient()
      .from("contest_question_answer_keys")
      .insert({
        contest_id: contestId,
        question_id: questionId,
        accepted_answers: contestAcceptedAnswers.join("\n"),
        tolerance: contestTolerance,
        math_grading_mode: submissionType === "math_expression" ? contestMathGradingMode : null,
      })
    if (answerKeyError) {
      console.error("Error saving contest answer key:", answerKeyError)
      await cleanupQuestionSetup()
      return NextResponse.json({ error: "Kontest cavab açarını saxlamaq olmadı." }, { status: 500 })
    }
  }
  return NextResponse.json(
    { id: questionId, title: questionTitle, order },
    { status: editingQuestionId ? 200 : 201 },
  )
}

export async function POST(request: NextRequest, context: RouteContext) {
  return saveContestQuestion(request, context, false)
}

export async function PUT(request: NextRequest, context: RouteContext) {
  return saveContestQuestion(request, context, true)
}

export async function DELETE(
  request: NextRequest,
  { params }: RouteContext,
) {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  const { id: contestId } = await params
  const questionId = request.nextUrl.searchParams.get("questionId")
  if (!questionId) {
    return NextResponse.json({ error: "Sual seçilməyib." }, { status: 400 })
  }

  const supabase = createClient(await cookies())
  const { data: contest, error: contestError } = await supabase
    .from("contests")
    .select("id, status")
    .eq("id", contestId)
    .maybeSingle()
  if (contestError) {
    console.error("Error checking contest before question deletion:", contestError)
    return NextResponse.json({ error: "Kontesti yoxlamaq olmadı." }, { status: 500 })
  }
  if (!contest) return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  if (contest.status !== "DRAFT") {
    return NextResponse.json(
      { error: "Yalnız layihə vəziyyətində olan kontestin sualları dəyişdirilə bilər." },
      { status: 409 },
    )
  }

  const { count, error: attemptsError } = await supabase
    .from("contest_attempts")
    .select("id", { count: "exact", head: true })
    .eq("contest_id", contestId)
  if (attemptsError) {
    console.error("Error checking contest attempts before question deletion:", attemptsError)
    return NextResponse.json(
      { error: "İştirak tarixçəsini yoxlamaq olmadı." },
      { status: 500 },
    )
  }
  if (count) {
    return NextResponse.json(
      { error: "İştirak tarixçəsi olan kontestin sualları dəyişdirilə bilməz." },
      { status: 409 },
    )
  }

  const { error } = await supabase
    .from("contest_questions")
    .delete()
    .eq("contest_id", contestId)
    .eq("question_id", questionId)
  if (error) {
    console.error("Error removing contest question:", error)
    return NextResponse.json({ error: "Sualı kontestdən silmək olmadı." }, { status: 500 })
  }
  return NextResponse.json({ success: true })
}
