import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import prisma from "@/lib/prisma"
import { getAuthSession } from "@/lib/auth"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export async function POST(request: Request) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (!isRecord(body) || typeof body.message !== "string") {
    return NextResponse.json({ error: "Mesaj mütləq daxil edilməlidir." }, { status: 400 })
  }

  const message = body.message.trim()
  if (message.length < 1 || message.length > 3000) {
    return NextResponse.json({ error: "Mesaj 1–3000 simvol arasında olmalıdır." }, { status: 400 })
  }

  try {
    const session = await getAuthSession()
    if (!session?.user.id) {
      return NextResponse.json(
        { error: "Təklif göndərmək üçün daxil olmalısınız." },
        { status: 401 }
      )
    }

    const supabase = createClient(await cookies())

    // Derive sender identity from the authenticated session — never trust the client.
    let senderName = session.user.username ?? session.user.email ?? "İstifadəçi"
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name, username")
      .eq("id", session.user.id)
      .maybeSingle()

    if (profile?.display_name) {
      senderName = profile.display_name
    } else if (profile?.username) {
      senderName = profile.username
    }

    await prisma.feedbackMessage.create({
      data: {
        senderName,
        message,
        userId: session.user.id,
      },
    })
  } catch (error) {
    console.error("Feedback submission failed:", error)
    return NextResponse.json(
      { error: "Mesajı saxlamaq olmadı. Yenidən cəhd edin." },
      { status: 500 },
    )
  }

  return NextResponse.json({ success: true }, { status: 201 })
}
