import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"
import { isMathExpressionCorrect } from "@/lib/math-expression-grading"

type RouteContext = { params: Promise<{ id: string }> }

function normalizeAnswer(value: string) {
  return value.normalize("NFC").trim().toLocaleLowerCase("az-AZ").replace(/\s+/g, " ")
}

function isTextAnswerCorrect(answer: string, acceptedAnswers: string, tolerance: number | null) {
  const submitted = normalizeAnswer(answer)
  const accepted = acceptedAnswers.split("\n").map(normalizeAnswer).filter(Boolean)
  if (accepted.includes(submitted)) return true

  const submittedNumber = Number(submitted.replace(",", "."))
  if (!Number.isFinite(submittedNumber)) return false

  return accepted.some((value) => {
    const acceptedNumber = Number(value.replace(",", "."))
    return Number.isFinite(acceptedNumber)
      && Math.abs(submittedNumber - acceptedNumber) <= (tolerance ?? 0)
  })
}

export async function POST(
  request: NextRequest,
  { params }: RouteContext,
) {
  const supabase = createClient(await cookies())
  const session = await getAuthSession(supabase)
  if (!session || session.user.role !== "user") {
    return NextResponse.json(
      { error: "Məsələni həll etmək üçün hesabınıza daxil olun." },
      { status: 401 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatı düzgün deyil." }, { status: 400 })
  }
  const rawAnswer =
    typeof body === "object" &&
    body !== null &&
    "answer" in body &&
    typeof body.answer === "string"
      ? body.answer.trim()
      : ""
  if (!rawAnswer || rawAnswer.length > 2000) {
    return NextResponse.json(
      { error: "Cavab 1-2000 simvol arasında olmalıdır." },
      { status: 400 },
    )
  }
  const { id } = await params

  const { data: question, error: questionError } = await supabase
    .from("questions")
    .select("id, is_published, question_type")
    .eq("id", id)
    .maybeSingle()
  if (questionError) {
    console.error("Error fetching problem for submission:", questionError)
    return NextResponse.json({ error: "Məsələni yoxlamaq olmadı." }, { status: 500 })
  }
  if (!question || !question.is_published) {
    return NextResponse.json({ error: "Məsələ tapılmadı." }, { status: 404 })
  }

  // Determine correctness based on question type.
  let isCorrect = false

  if (question.question_type === "multiple_choice" || question.question_type === "multiple_select") {
    const selectedIds = rawAnswer.split(",").map((s) => s.trim()).filter(Boolean)
    if (selectedIds.length === 0) {
      return NextResponse.json(
        { error: "Ən azı bir cavab variantsı seçin." },
        { status: 400 },
      )
    }

    const { data: allChoices, error: choicesError } = await supabase
      .from("question_choices")
      .select("id")
      .eq("question_id", id)
    if (choicesError) {
      console.error("Error fetching choices:", choicesError)
      return NextResponse.json({ error: "Cavab variantslarını yoxlamaq olmadı." }, { status: 500 })
    }

    const { data: choiceKeys, error: choiceKeysError } = await createServiceClient()
      .from("question_choice_keys")
      .select("choice_id")
      .eq("is_correct", true)
      .in("choice_id", (allChoices ?? []).map((choice) => choice.id))
    if (choiceKeysError) {
      console.error("Error fetching choice answer key:", choiceKeysError)
      return NextResponse.json({ error: "Cavab açarını yoxlamaq olmadı." }, { status: 500 })
    }
    const correctChoiceIds = new Set((choiceKeys ?? []).map((key) => key.choice_id))
    if (correctChoiceIds.size === 0) {
      return NextResponse.json(
        { error: "Bu məsələ üçün düzgün cavab variantı təyin edilməyib." },
        { status: 422 },
      )
    }
    const selectedSet = new Set(selectedIds)

    if (question.question_type === "multiple_choice") {
      isCorrect =
        selectedIds.length === 1 && correctChoiceIds.has(selectedIds[0])
    } else {
      isCorrect =
        selectedSet.size === correctChoiceIds.size &&
        [...selectedSet].every((id) => correctChoiceIds.has(id))
    }
  } else {
    // Answer keys are admin-only under RLS; retrieve them server-side after auth.
    const { data: solution, error: solutionError } = await createServiceClient()
      .from("question_solutions")
      .select("accepted_answers, tolerance, math_grading_mode")
      .eq("question_id", id)
      .maybeSingle()
    if (solutionError) {
      console.error("Error fetching problem solution:", solutionError)
      return NextResponse.json({ error: "Məsələ cavabını yoxlamaq olmadı." }, { status: 500 })
    }
    if (!solution?.accepted_answers.trim()) {
      return NextResponse.json(
        { error: "Bu məsələ üçün düzgün cavab admin tərəfindən təyin edilməyib." },
        { status: 422 },
      )
    }
    if (question.question_type === "mathematical") {
      if (solution.math_grading_mode !== "symbolic" && solution.math_grading_mode !== "numeric") {
        return NextResponse.json(
          { error: "Bu məsələ üçün riyazi cavabın yoxlama üsulu düzgün təyin edilməyib." },
          { status: 422 },
        )
      }
      isCorrect = isMathExpressionCorrect(
        rawAnswer,
        solution.accepted_answers,
        solution.math_grading_mode,
        solution.tolerance,
      )
    } else {
      isCorrect = isTextAnswerCorrect(rawAnswer, solution.accepted_answers, solution.tolerance)
    }
  }

  if (!isCorrect) {
    return NextResponse.json({ isCorrect: false, xpAwarded: 0 })
  }

  const { data: completion, error: completionError } = await createServiceClient().rpc(
    "complete_problemset_question",
    {
      p_user_id: session.user.id,
      p_question_id: id,
      p_xp: 0,
    },
  )
  if (completionError) {
    console.error("Error recording problem completion:", completionError)
    const functionMissing =
      completionError.code === "PGRST202" || completionError.code === "42883"
    const xpValidationOutdated =
      completionError.message.includes("XP award is outside the allowed range")
    return NextResponse.json(
      {
        error: functionMissing
          ? "Problemset həll miqrasiyası Supabase-də tətbiq edilməyib."
          : xpValidationOutdated
            ? "Problemset həll miqrasiyası köhnədir. Supabase-də 20261102044538_disable_problemset_xp.sql faylını tətbiq edin."
          : "Cavab düzgündür, lakin həll statusu saxlanmadı. Bir daha cəhd edin.",
      },
      { status: 500 },
    )
  }

  revalidatePath("/problems")
  return NextResponse.json({
    isCorrect: true,
    xpAwarded: completion.xpAwarded,
    totalXp: completion.totalXp,
    alreadySolved: completion.alreadySolved,
  })
}
