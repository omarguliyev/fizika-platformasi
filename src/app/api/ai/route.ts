import { NextRequest, NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { getAuthSession } from "@/lib/auth"

const GEMINI_API_BASE =
  "https://generativelanguage.googleapis.com/v1beta/models"
const DEFAULT_MODEL = "gemini-3.8-flash"
const FALLBACK_MODEL = "gemini-3.1-flash-lite"
const SUPPORTED_MODELS = new Set([DEFAULT_MODEL, FALLBACK_MODEL])

function getConfiguredModel() {
  const configuredModel = process.env.GOOGLE_AI_MODEL?.trim()
  return configuredModel && SUPPORTED_MODELS.has(configuredModel)
    ? configuredModel
    : DEFAULT_MODEL
}

function getCauseCode(error: unknown) {
  if (!(error instanceof Error) || !("cause" in error)) return undefined
  const cause = error.cause
  if (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    typeof cause.code === "string"
  ) {
    return cause.code
  }
  return undefined
}

type GeminiResponse = {
  error?: { message?: string; status?: string }
  candidates?: Array<{
    finishReason?: string
    content?: { parts?: Array<{ text?: string }> }
  }>
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user?.role !== "user" && session?.user?.role !== "admin") {
    return NextResponse.json(
      { error: "AI köməkçisindən istifadə etmək üçün daxil olun." },
      { status: 401 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu formatı düzgün deyil." }, { status: 400 })
  }

  const message =
    typeof (body as { message?: unknown })?.message === "string"
      ? (body as { message: string }).message.trim()
      : ""
  if (!message || message.length > 12000) {
    return NextResponse.json(
      { error: "Mesaj boş ola bilməz və 12000 simvoldan uzun olmamalıdır." },
      { status: 400 },
    )
  }

  let settings
  try {
    settings = await prisma.aISettings.findFirst({ where: { isActive: true } })
  } catch (error) {
    console.error("AI settings lookup failed:", error)
    return NextResponse.json(
      {
        error:
          "AI ayarlarını oxumaq olmadı. Verilənlər bazası migration-larını tətbiq edin və tətbiqi yenidən başladın.",
      },
      { status: 503 },
    )
  }

  const model =
    settings?.provider === "google" && SUPPORTED_MODELS.has(settings.model)
      ? settings.model
      : getConfiguredModel()
  const temperature =
    settings?.temperature ?? Number(process.env.AI_TEMPERATURE || 0.7)
  const maxTokens =
    settings?.maxTokens ?? Number(process.env.AI_MAX_TOKENS || 1000)
  const systemPrompt =
    settings?.systemPrompt ||
    process.env.AI_SYSTEM_PROMPT ||
    "Siz Fizika Platformasının olimpiadaya hazırlıq köməkçisisiniz. Cavabları Azərbaycan dilində, aydın və mərhələli verin."

  if (
    !Number.isFinite(temperature) ||
    temperature < 0 ||
    temperature > 2 ||
    !Number.isInteger(maxTokens) ||
    maxTokens < 1 ||
    maxTokens > 32768
  ) {
    console.error("Invalid AI settings", { model, temperature, maxTokens })
    return NextResponse.json(
      { error: "AI parametrləri düzgün konfiqurasiya edilməyib." },
      { status: 500 },
    )
  }

  const apiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim()
  if (!apiKey) {
    console.error("Gemini API key is not configured")
    return NextResponse.json(
      {
        error:
          "Gemini API açarı serverdə yoxdur. Açarı .env.local faylında GEMINI_API_KEY kimi qeyd edin və tətbiqi yenidən başladın.",
      },
      { status: 503 },
    )
  }

  const modelsTried = [model]
  let activeModel = model
  try {
    const requestModel = (modelName: string) =>
      fetch(
        `${GEMINI_API_BASE}/${encodeURIComponent(modelName)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents: [
              {
                role: "user",
                parts: [{ text: message }],
              },
            ],
            generationConfig: {
              temperature,
              maxOutputTokens: maxTokens,
            },
          }),
          signal: AbortSignal.timeout(30000),
        },
      )

    let upstream = await requestModel(activeModel)
    if (upstream.status === 503) {
      activeModel =
        model === DEFAULT_MODEL ? FALLBACK_MODEL : DEFAULT_MODEL
      modelsTried.push(activeModel)
      console.warn("Gemini model is overloaded; trying fallback model", {
        model,
        fallbackModel: activeModel,
      })
      upstream = await requestModel(activeModel)
    }

    const responseText = await upstream.text()
    let data: GeminiResponse
    try {
      data = JSON.parse(responseText)
    } catch {
      console.error("Gemini returned malformed JSON", {
        status: upstream.status,
        model: activeModel,
      })
      return NextResponse.json(
        { error: "Gemini AI xidmətindən səhv cavab gəldi." },
        { status: 502 },
      )
    }

    if (!upstream.ok) {
      const detail =
        data.error?.message || upstream.statusText || "Naməlum Gemini API xətası"
      console.error("Gemini request failed", {
        status: upstream.status,
        model: activeModel,
        modelsTried,
        detail: detail.slice(0, 500),
      })
      const status =
        upstream.status === 429 || upstream.status === 503
          ? upstream.status
          : upstream.status >= 500
            ? 502
            : upstream.status
      const error =
        upstream.status === 401
          ? "Gemini API açarı etibarsızdır. Google AI Studio-da yaradılmış açarı yoxlayın."
          : upstream.status === 403
            ? "Google Gemini API sorğunu rədd etdi. API açarının icazələrini və Google AI Studio layihəsini yoxlayın."
            : upstream.status === 429
              ? "Gemini API sorğu limiti/quota həddi dolub. Bir az sonra yenidən cəhd edin."
              : upstream.status === 503
                ? "Gemini-nin əsas və ehtiyat modelləri hazırda yüksək tələbat altındadır. Bir neçə dəqiqə sonra yenidən cəhd edin. Problem davam edərsə, Google AI Studio-da layihə kvotasını yoxlayın."
                : upstream.status === 404 || upstream.status === 410
                  ? "Gemini modeli tapılmadı və ya mövcud deyil. Admin AI ayarlarında dəstəklənən modeli seçin."
                  : `Gemini AI sorğusu uğursuz oldu (${upstream.status}): ${detail.slice(0, 250)}`
      return NextResponse.json({ error }, { status })
    }

    const candidate = data.candidates?.[0]
    const answer = candidate?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim()
    if (!answer) {
      console.error("Gemini response did not contain an answer", {
        status: upstream.status,
        model: activeModel,
        finishReason: candidate?.finishReason,
      })
      return NextResponse.json(
        {
          error:
            candidate?.finishReason === "SAFETY"
              ? "Gemini təhlükəsizlik filtri səbəbindən cavab yarada bilmədi. Sualı başqa cür ifadə edin."
              : "AI xidmətindən düzgün cavab alınmadı.",
        },
        { status: 502 },
      )
    }

    return NextResponse.json({ message: answer })
  } catch (error) {
    const causeCode = getCauseCode(error)
    const errorName = error instanceof Error ? error.name : "UnknownError"
    const timedOut =
      errorName === "TimeoutError" || causeCode?.includes("TIMEOUT") === true
    console.error(
      "Gemini request failed before response:",
      {
        errorName,
        message: error instanceof Error ? error.message : "unknown error",
        causeCode,
        model: activeModel,
        modelsTried,
      },
    )
    return NextResponse.json(
      {
        error: timedOut
          ? "Gemini sorğusu vaxtında cavab vermədi. Bir az sonra yenidən cəhd edin; serverin xarici bağlantısını və Google AI Studio limitlərini yoxlayın."
          : "Tətbiq serveri Gemini API-yə qoşula bilmədi. Serverin internet, DNS, firewall və proxy ayarlarını yoxlayın.",
      },
      { status: timedOut ? 504 : 502 },
    )
  }
}
