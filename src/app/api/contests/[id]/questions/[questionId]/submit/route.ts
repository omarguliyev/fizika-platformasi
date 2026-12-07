import { randomUUID } from "crypto"
import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { getContestSolvePercent, isContestAnswerCorrect } from "@/lib/contests"
import { isMathExpressionCorrect } from "@/lib/math-expression-grading"
import { CONTEST_WRONG_ANSWER_PENALTY } from "@/lib/contest-scoring"
import { createServiceClient } from "@/utils/supabase/service"
import { createClient } from "@/utils/supabase/server"

const IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
])
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function internalSubmissionErrorResponse(
  label: string,
  message: string,
  reason: unknown,
  additionalData: { submissionRecorded?: boolean } = {},
) {
  const referenceId = randomUUID()
  console.error(label, { referenceId, error: reason })
  return NextResponse.json(
    {
      error: message,
      ...additionalData,
    },
    { status: 500 },
  )
}

function hasImageSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === "image/jpeg") {
    return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (mimeType === "image/png") {
    return bytes.length > 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  }
  return mimeType === "image/webp" &&
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
}

async function checkPracticeAnswer(
  contestId: string,
  questionId: string,
  submissionType: string,
  answer: string,
): Promise<boolean | null> {
  const service = createServiceClient()

  if (submissionType === "multiple_choice" || submissionType === "multiple_select") {
    const { data: choices, error: choicesError } = await service
      .from("contest_question_choices")
      .select("id")
      .eq("contest_id", contestId)
      .eq("question_id", questionId)
    if (choicesError) {
      console.error("Could not load choices for contest practice check:", choicesError)
      return null
    }

    const choiceIds = (choices ?? []).map((choice) => choice.id)
    if (!choiceIds.length) return false

    const { data: keys, error: keysError } = await service
      .from("contest_question_choice_keys")
      .select("choice_id")
      .eq("is_correct", true)
      .in("choice_id", choiceIds)
    if (keysError) {
      console.error("Could not load answer keys for contest practice check:", keysError)
      return null
    }

    return isContestAnswerCorrect(
      answer,
      "",
      null,
      submissionType,
      (keys ?? []).map((key) => key.choice_id),
    )
  }

  const { data: solution, error: solutionError } = await service
    .from("contest_question_answer_keys")
    .select("accepted_answers, tolerance, math_grading_mode")
    .eq("contest_id", contestId)
    .eq("question_id", questionId)
    .maybeSingle()
  if (solutionError) {
    console.error("Could not load answer key for contest practice check:", solutionError)
    return null
  }

  if (submissionType === "math_expression") {
    if (solution?.math_grading_mode !== "symbolic" && solution?.math_grading_mode !== "numeric") {
      console.error("Contest math answer key has an invalid grading mode.", { contestId, questionId })
      return null
    }
    return isMathExpressionCorrect(
      answer,
      solution?.accepted_answers ?? "",
      solution.math_grading_mode,
      solution?.tolerance ?? null,
    )
  }

  return isContestAnswerCorrect(
    answer,
    solution?.accepted_answers ?? "",
    solution?.tolerance ?? null,
    submissionType,
  )
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; questionId: string }> },
) {
  const session = await getAuthSession()
  if (session?.user.role !== "user") {
    return NextResponse.json(
      { error: "Cavab göndərmək üçün hesabınıza daxil olun." },
      { status: 401 },
    )
  }

  const { id: contestId, questionId } = await params
  const isMultipart = request.headers.get("content-type")?.includes("multipart/form-data")
  let answer = ""
  let submissionRequestId: string = randomUUID()
  let imageFiles: File[] = []
  try {
    if (isMultipart) {
      const formData = await request.formData()
      const answerField = formData.get("answer")
      answer = typeof answerField === "string" ? answerField.trim() : ""
      imageFiles = formData.getAll("images").filter((file): file is File => file instanceof File)
    } else {
      const body: unknown = await request.json()
      answer =
        typeof body === "object" && body !== null && "answer" in body &&
        typeof body.answer === "string"
          ? body.answer.trim()
          : ""
      if (typeof body === "object" && body !== null && "submissionRequestId" in body) {
        if (
          typeof body.submissionRequestId !== "string" ||
          !REQUEST_ID_PATTERN.test(body.submissionRequestId)
        ) {
          throw new Error("Invalid submission request id.")
        }
        submissionRequestId = body.submissionRequestId
      }
    }
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  if (answer.length > 2000 || (!answer && imageFiles.length === 0)) {
    return NextResponse.json(
      { error: "Cavab 2000 simvoldan çox ola bilməz; həll göndərmək üçün şəkil əlavə edin." },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  const { data: config, error: configError } = await supabase
    .from("contest_questions")
    .select("points, submission_type, require_solution_images, max_solution_images, max_solution_image_bytes")
    .eq("contest_id", contestId)
    .eq("question_id", questionId)
    .maybeSingle()
  if (configError) {
    console.error("Could not load contest submission configuration:", configError)
    return NextResponse.json(
      { error: "Sualın göndəriş tələblərini yoxlamaq olmadı." },
      { status: 500 },
    )
  }
  if (!config) {
    return NextResponse.json({ error: "Kontest sualı tapılmadı." }, { status: 404 })
  }

  if (config.submission_type === "solution_required") {
    if (imageFiles.length > config.max_solution_images) {
      return NextResponse.json(
        { error: `Ən çox ${config.max_solution_images} şəkil yükləyə bilərsiniz.` },
        { status: 400 },
      )
    }
    if (config.require_solution_images && imageFiles.length === 0) {
      return NextResponse.json({ error: "Həllinizin ən azı bir şəklini yükləyin." }, { status: 400 })
    }
    const uploadedPaths: string[] = []
    try {
      const storage = supabase.storage.from("contest-solutions")
      for (const file of imageFiles) {
        const extension = IMAGE_TYPES.get(file.type)
        if (!extension || file.size === 0 || file.size > config.max_solution_image_bytes) {
          throw new Error("Şəkillər JPEG, PNG və ya WEBP olmalı və icazə verilən ölçünü aşmamalıdır.")
        }
        const bytes = new Uint8Array(await file.arrayBuffer())
        if (!hasImageSignature(bytes, file.type)) {
          throw new Error("Yüklənən faylın formatı şəkil məzmununa uyğun deyil.")
        }
        const path = `${contestId}/${session.user.id}/${questionId}/${randomUUID()}.${extension}`
        const { data, error } = await storage.upload(path, file, {
          contentType: file.type,
          upsert: false,
        })
        if (error) {
          console.error("Contest solution image upload failed:", error)
          throw new Error("Həll şəklini təhlükəsiz yadda saxlamaq olmadı.")
        }
        uploadedPaths.push(data.path)
      }

      const { data, error } = await supabase.rpc("submit_contest_solution", {
        p_contest_id: contestId,
        p_question_id: questionId,
        p_answer: answer || null,
        p_image_paths: uploadedPaths,
      })
      if (error) throw error
      return NextResponse.json(data, { status: 201 })
    } catch (reason) {
      if (uploadedPaths.length) {
        const { error: cleanupError } = await createServiceClient()
          .storage.from("contest-solutions").remove(uploadedPaths)
        if (cleanupError) {
          console.error("Could not remove images from failed solution submission:", cleanupError)
        }
      }
      const message = reason instanceof Error ? reason.message : ""
      if (message.startsWith("Şəkil") || message.startsWith("Yüklənən")) {
        return NextResponse.json({ error: message }, { status: 400 })
      }
      if (message.includes("SOLUTION_IMAGE_REQUIRED")) {
        return NextResponse.json({ error: "Həll şəklini əlavə etmək tələb olunur." }, { status: 400 })
      }
      if (message.includes("TOO_MANY_IMAGES")) {
        return NextResponse.json(
          { error: `Ən çox ${config.max_solution_images} şəkil yükləyə bilərsiniz.` },
          { status: 400 },
        )
      }
      if (message.includes("SOLUTION_IMAGE_NOT_FOUND") || message.includes("INVALID_SOLUTION_IMAGE_PATH")) {
        return NextResponse.json({ error: "Göndərilən həll şəkilləri etibarlı deyil." }, { status: 400 })
      }
      if (message.includes("CONTEST_NOT_STARTED_OR_QUESTION_NOT_FOUND")) {
        return NextResponse.json({ error: "Kontestin vaxtı bitib və ya sual tapılmadı." }, { status: 400 })
      }
      return internalSubmissionErrorResponse(
        "Contest solution submission failed:",
        "Həllinizi göndərmək olmadı.",
        reason,
      )
    }
  }

  if (imageFiles.length) {
    return NextResponse.json({ error: "Bu sual şəkil göndərişi tələb etmir." }, { status: 400 })
  }
  if (!answer) return NextResponse.json({ error: "Cavabınızı daxil edin." }, { status: 400 })

  const { data: contest, error: contestError } = await supabase
    .from("contests")
    .select("status, ends_at, finalized_at, progression_enabled")
    .eq("id", contestId)
    .maybeSingle()
  if (contestError) {
    console.error("Could not check contest submission mode:", contestError)
    return NextResponse.json(
      { error: "Kontestin vəziyyətini yoxlamaq olmadı." },
      { status: 500 },
    )
  }
  if (!contest) {
    return NextResponse.json({ error: "Kontest tapılmadı." }, { status: 404 })
  }

  let isPracticeSubmission =
    contest.status === "COMPLETED" ||
    Boolean(contest.finalized_at) ||
    (contest.ends_at !== null && Date.parse(contest.ends_at) < Date.now())

  let data: unknown
  let error: { message: string; code?: string } | null = null
  if (isPracticeSubmission) {
    const service = createServiceClient()
    const { data: requestSubmission, error: recoveryError } = await service
      .from("contest_submissions")
      .select(
        "answer, is_correct, points, xp_awarded, status, is_practice, attempt:contest_attempts!inner(user_id,contest_id)",
      )
      .eq("request_id", submissionRequestId)
      .eq("question_id", questionId)
      .eq("attempt.user_id", session.user.id)
      .eq("attempt.contest_id", contestId)
      .eq("is_practice", false)
      .maybeSingle()
    if (recoveryError) {
      return internalSubmissionErrorResponse(
        "Could not recover a previous contest submission:",
        "Əvvəlki cavabın tarixçəsini yoxlamaq olmadı.",
        recoveryError,
      )
    }

    let previousSubmission = requestSubmission
    if (!previousSubmission && config.submission_type !== "solution_required") {
      const { data: matchingSubmission, error: matchingSubmissionError } = await service
        .from("contest_submissions")
        .select(
          "answer, is_correct, points, xp_awarded, status, is_practice, attempt:contest_attempts!inner(user_id,contest_id)",
        )
        .eq("answer", answer)
        .eq("status", "evaluated")
        .eq("question_id", questionId)
        .eq("attempt.user_id", session.user.id)
        .eq("attempt.contest_id", contestId)
        .eq("is_practice", false)
        .order("submitted_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (matchingSubmissionError) {
        return internalSubmissionErrorResponse(
          "Could not recover a matching evaluated contest submission:",
          "Əvvəlki cavabın tarixçəsini yoxlamaq olmadı.",
          matchingSubmissionError,
        )
      }
      previousSubmission = matchingSubmission
    }

    if (previousSubmission) {
      if (previousSubmission.answer !== answer) {
        return NextResponse.json(
          { error: "Bu göndəriş sorğusu başqa cavabla istifadə olunub. Yenidən göndərin." },
          { status: 409 },
        )
      }
      if (previousSubmission.status !== "evaluated") {
        return NextResponse.json(
          { error: "Əvvəlki rəsmi cavab hələ qiymətləndirilməyib." },
          { status: 409 },
        )
      }

      const { data: stats, error: statsError } = await supabase.rpc(
        "get_contest_question_progress_stats",
        { p_contest_id: contestId },
      )
      if (statsError) {
        return internalSubmissionErrorResponse(
          "Could not load statistics for a recovered contest submission:",
          "Cavab statistikasını yükləmək olmadı.",
          statsError,
        )
      }
      const statRows = (stats ?? []) as Array<{
        question_id: string
        correct_count: number | string
        written_count: number | string
        participant_count: number | string
      }>
      const questionStats = statRows.find((row) => row.question_id === questionId)
      const { data: profile, error: profileError } = await service
        .from("profiles")
        .select("xp")
        .eq("id", session.user.id)
        .maybeSingle()
      if (profileError) {
        return internalSubmissionErrorResponse(
          "Could not load the profile for a recovered contest submission:",
          "İstifadəçi məlumatlarını yükləmək olmadı.",
          profileError,
        )
      }

      const currentXp = profile?.xp ?? 0
      data = {
        isCorrect: previousSubmission.is_correct,
        xpAwarded: previousSubmission.xp_awarded,
        pointsAwarded: previousSubmission.points,
        progressionEnabled: contest.progression_enabled,
        totalXp: currentXp,
        correctCount: Number(questionStats?.correct_count ?? 0),
        writtenCount: questionStats ? Number(questionStats.written_count) : undefined,
        participantCount: Number(questionStats?.participant_count ?? 0),
        currentXp,
        isPractice: false,
      }
      isPracticeSubmission = false
    } else {
      const isCorrect = await checkPracticeAnswer(
        contestId,
        questionId,
        config.submission_type,
        answer,
      )
      if (isCorrect === null) {
        return NextResponse.json({ error: "Cavabı yoxlamaq olmadı." }, { status: 500 })
      }
      data = { isCorrect }
    }
  } else {
    let activeSubmission: {
      data: unknown
      error: { message: string; code?: string } | null
    }
    if (config.submission_type === "math_expression") {
      const { data: answerKey, error: answerKeyError } = await createServiceClient()
        .from("contest_question_answer_keys")
        .select("accepted_answers, tolerance, math_grading_mode")
        .eq("contest_id", contestId)
        .eq("question_id", questionId)
        .maybeSingle()
      if (answerKeyError) {
        return internalSubmissionErrorResponse(
          "Could not load the contest math answer key:",
          "Riyazi cavab açarını yükləmək olmadı.",
          answerKeyError,
        )
      }
      if (
        !answerKey?.accepted_answers.trim() ||
        (answerKey.math_grading_mode !== "symbolic" && answerKey.math_grading_mode !== "numeric")
      ) {
        return NextResponse.json(
          { error: "Bu sual üçün riyazi cavab açarı düzgün təyin edilməyib." },
          { status: 422 },
        )
      }

      const acceptedAnswer = answerKey.accepted_answers
        .split(/\r?\n/)
        .map((value: string) => value.trim())
        .find(Boolean)
      if (!acceptedAnswer) {
        return NextResponse.json(
          { error: "Bu sual üçün riyazi cavab açarı düzgün təyin edilməyib." },
          { status: 422 },
        )
      }
      const isCorrect = isMathExpressionCorrect(
        answer,
        answerKey.accepted_answers,
        answerKey.math_grading_mode,
        answerKey.tolerance,
      )
      const service = createServiceClient()
      activeSubmission = await service.rpc("submit_contest_math_answer", {
        p_user_id: session.user.id,
        p_contest_id: contestId,
        p_question_id: questionId,
        p_answer: answer,
        p_grading_answer: isCorrect ? acceptedAnswer : answer,
        p_request_id: submissionRequestId,
      })
    } else {
      activeSubmission = await supabase.rpc("submit_contest_answer", {
        p_contest_id: contestId,
        p_question_id: questionId,
        p_answer: answer,
        p_request_id: submissionRequestId,
      })
    }
    if (activeSubmission.error?.message.includes("QUESTION_ALREADY_SOLVED")) {
      const isCorrect = await checkPracticeAnswer(
        contestId,
        questionId,
        config.submission_type,
        answer,
      )
      if (isCorrect === null) {
        return NextResponse.json({ error: "Cavabı yoxlamaq olmadı." }, { status: 500 })
      }
      isPracticeSubmission = true
      data = { isCorrect }
    } else {
      data = activeSubmission.data
      error = activeSubmission.error
    }
  }
  if (error) {
    const message = error.message
    if (message.includes("AUTHENTICATION_REQUIRED")) {
      return NextResponse.json(
        { error: "Sessiyanız bitib. Yenidən daxil olun." },
        { status: 401 },
      )
    }
    if (message.includes("SUBMISSION_REQUEST_ID_REUSED")) {
      return NextResponse.json(
        { error: "Bu göndəriş sorğusu başqa cavabla istifadə olunub. Yenidən göndərin." },
        { status: 409 },
      )
    }
    if (message.includes("SOLUTION_UPLOAD_REQUIRED")) {
      return NextResponse.json({ error: "Bu sual üçün həll şəkli göndərmək lazımdır." }, { status: 400 })
    }
    if (message.includes("CONTEST_NOT_FOUND") || message.includes("QUESTION_NOT_FOUND")) {
      return NextResponse.json({ error: "Kontest və ya sual tapılmadı." }, { status: 404 })
    }
    if (
      message.includes("CONTEST_NOT_STARTED") ||
      message.includes("CONTEST_ENDED") ||
      message.includes("CONTEST_NOT_ENDED") ||
      message.includes("INVALID_ANSWER")
    ) {
      return NextResponse.json(
        { error: "Kontestin vaxtı və ya cavab məlumatı etibarlı deyil." },
        { status: 400 },
      )
    }
    return internalSubmissionErrorResponse(
      "Contest answer submission failed:",
      "Cavabı göndərmək mümkün olmadı.",
      error,
    )
  }

  if (!data || typeof data !== "object") {
    console.error("Contest answer submission returned an invalid result.")
    return NextResponse.json({ error: "Cavab nəticəsini oxumaq olmadı." }, { status: 500 })
  }
  if (isPracticeSubmission) {
    const practiceResult = data as { isCorrect?: unknown }
    if (typeof practiceResult.isCorrect !== "boolean") {
      console.error("Contest practice submission returned an invalid result.")
      return NextResponse.json({ error: "Cavab nəticəsini oxumaq olmadı." }, { status: 500 })
    }
    return NextResponse.json(
      {
        isCorrect: practiceResult.isCorrect,
        pointsAwarded: 0,
        isPractice: true,
      },
      { status: 201 },
    )
  }

  const result = data as {
    isCorrect: boolean
    xpAwarded: number
    pointsAwarded: number
    dynamicCp?: number
    wrongAttempts?: number
    progressionEnabled: boolean
    totalXp: number
    correctCount: number
    writtenCount?: number
    participantCount: number
    currentXp: number
    isPractice: boolean
  }
  if (typeof result.isCorrect !== "boolean") {
    console.error("Contest answer RPC returned an invalid correctness result.", { result })
  }
  if (typeof result.pointsAwarded !== "number" || !Number.isFinite(result.pointsAwarded)) {
    console.error("Contest answer RPC returned an invalid points value.", { result })
    result.pointsAwarded = result.isCorrect ? config.points : result.isPractice ? 0 : -100
  } else {
    const normalizedPoints = result.isCorrect
      ? Math.max(0, Math.min(config.points, Math.round(result.pointsAwarded)))
      : result.isPractice
        ? 0
        : -100
    if (normalizedPoints !== result.pointsAwarded) {
      console.error("Contest answer RPC points were normalized.", {
        returnedPoints: result.pointsAwarded,
        normalizedPoints,
        questionPoints: config.points,
      })
    }
    result.pointsAwarded = normalizedPoints
  }
  let writtenCount = result.writtenCount
  if (
    typeof writtenCount !== "number" ||
    !Number.isSafeInteger(writtenCount) ||
    writtenCount < 0
  ) {
    const { data: stats, error: statsError } = await supabase.rpc(
      "get_contest_question_progress_stats",
      { p_contest_id: contestId },
    )
    if (statsError) {
      return internalSubmissionErrorResponse(
        "Could not load writer statistics after a contest submission:",
        "Sualın yazı statistikasını yükləmək olmadı.",
        statsError,
        { submissionRecorded: true },
      )
    }
    const questionStats = ((stats ?? []) as Array<{
      question_id: string
      written_count: number | string
    }>).find((row) => row.question_id === questionId)
    if (!questionStats) {
      return internalSubmissionErrorResponse(
        "Contest writer statistics did not include the submitted question:",
        "Sualın yazı statistikasını tapmaq olmadı.",
        new Error("Question progress row missing."),
        { submissionRecorded: true },
      )
    }
    writtenCount = Number(questionStats.written_count)
  }
  if (!Number.isSafeInteger(writtenCount) || writtenCount < 0) {
    return internalSubmissionErrorResponse(
      "Contest writer statistics returned an invalid count:",
      "Sualın yazı statistikasını oxumaq olmadı.",
      new Error("Invalid written count."),
      { submissionRecorded: true },
    )
  }
  let questionPointsAwarded = 0
  let penaltyPoints = 0
  if (!result.isPractice) {
    if (
      typeof result.dynamicCp !== "number" ||
      !Number.isSafeInteger(result.dynamicCp) ||
      result.dynamicCp < 0 ||
      result.dynamicCp > config.points
    ) {
      return internalSubmissionErrorResponse(
        "Contest answer RPC returned an invalid dynamic CP value:",
        "Sualın CP nəticəsini oxumaq olmadı.",
        new Error("Invalid dynamic CP value."),
        { submissionRecorded: true },
      )
    }
    if (
      typeof result.wrongAttempts !== "number" ||
      !Number.isSafeInteger(result.wrongAttempts) ||
      result.wrongAttempts < 0
    ) {
      return internalSubmissionErrorResponse(
        "Contest answer RPC returned an invalid wrong-attempt count:",
        "Səhv cəhdlərin sayını oxumaq olmadı.",
        new Error("Invalid wrong-attempt count."),
        { submissionRecorded: true },
      )
    }
    questionPointsAwarded = result.isCorrect ? result.dynamicCp : 0
    const totalWrongAttempts = result.wrongAttempts + (result.isCorrect ? 0 : 1)
    penaltyPoints = -CONTEST_WRONG_ANSWER_PENALTY * totalWrongAttempts
  }
  return NextResponse.json(
    {
      isCorrect: result.isCorrect,
      xpAwarded: result.xpAwarded,
      pointsAwarded: result.pointsAwarded,
      questionPointsAwarded,
      penaltyPoints,
      progressionEnabled: result.progressionEnabled,
      totalXp: result.totalXp,
      writtenCount,
      solvedPercent: getContestSolvePercent(result.correctCount, result.participantCount),
      currentXp: result.currentXp,
      isPractice: result.isPractice,
    },
    { status: 201 },
  )
}
