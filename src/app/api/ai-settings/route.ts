import { NextRequest, NextResponse } from "next/server"
import prisma from "@/lib/prisma"
import { getAuthSession } from "@/lib/auth"

const DEFAULT_MODEL = "gemini-3.8-flash"
const SUPPORTED_MODELS = new Set([DEFAULT_MODEL, "gemini-3.1-flash-lite"])

function getConfiguredModel() {
  const configuredModel = process.env.GOOGLE_AI_MODEL?.trim()
  return configuredModel && SUPPORTED_MODELS.has(configuredModel)
    ? configuredModel
    : DEFAULT_MODEL
}

function isGeminiApiKeyConfigured() {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim(),
  )
}

export async function GET() {
  const session = await getAuthSession()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  try {
    const settings = await prisma.aISettings.findFirst({
      where: { isActive: true },
    })

    return NextResponse.json({
      provider: "google",
      model:
        settings?.provider === "google" && SUPPORTED_MODELS.has(settings.model)
          ? settings.model
          : getConfiguredModel(),
      temperature: settings?.temperature ?? 0.7,
      maxTokens: settings?.maxTokens ?? 1000,
      systemPrompt:
        settings?.systemPrompt ||
        process.env.AI_SYSTEM_PROMPT ||
        "Siz Fizika Platformasının olimpiadaya hazırlıq köməkçisisiniz. Cavabları Azərbaycan dilində, aydın və mərhələli verin.",
      geminiApiKeyConfigured: isGeminiApiKeyConfigured(),
    })
  } catch (error) {
    console.error("Error fetching AI settings:", error)
    return NextResponse.json(
      { error: "AI ayarlarını yükləmək olmadı." },
      { status: 500 },
    )
  }
}

export async function PUT(request: NextRequest) {
  const session = await getAuthSession()
  if (session?.user?.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { error: "Sorğu məlumatları düzgün deyil." },
      { status: 400 },
    )
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "AI parametrləri düzgün deyil." },
      { status: 400 },
    )
  }

  const { provider, model, temperature, maxTokens, systemPrompt } = body as {
    provider?: unknown
    model?: unknown
    temperature?: unknown
    maxTokens?: unknown
    systemPrompt?: unknown
  }
  if (
    provider !== "google" ||
    typeof model !== "string" ||
    !SUPPORTED_MODELS.has(model) ||
    !Number.isFinite(Number(temperature)) ||
    Number(temperature) < 0 ||
    Number(temperature) > 2 ||
    !Number.isInteger(Number(maxTokens)) ||
    Number(maxTokens) < 1 ||
    Number(maxTokens) > 32768 ||
    typeof systemPrompt !== "string"
  ) {
    return NextResponse.json(
      { error: "AI parametrləri düzgün deyil." },
      { status: 400 },
    )
  }

  try {
    const settings = await prisma.$transaction(async (transaction) => {
      await transaction.aISettings.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      })
      return transaction.aISettings.create({
        data: {
          provider: "google",
          model,
          temperature: Number(temperature),
          maxTokens: Number(maxTokens),
          systemPrompt,
          isActive: true,
        },
      })
    })

    return NextResponse.json({
      ...settings,
      geminiApiKeyConfigured: isGeminiApiKeyConfigured(),
    })
  } catch (error) {
    console.error("Error updating AI settings:", error)
    return NextResponse.json(
      {
        error:
          "AI ayarlarını yadda saxlamaq olmadı. Serverdəki verilənlər bazası migration-larını və Prisma client-i yoxlayıb tətbiqi yenidən başladın.",
      },
      { status: 500 },
    )
  }
}
