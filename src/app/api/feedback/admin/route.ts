import { NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import prisma from "@/lib/prisma"

const PAGE_SIZE = 50
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function authorizeAdmin() {
  const session = await getAuthSession()
  if (!session?.user.id) {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 401 })
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }
  return null
}

export async function GET(request: Request) {
  const authorizationError = await authorizeAdmin()
  if (authorizationError) return authorizationError

  const url = new URL(request.url)
  const requestedOffset = Number(url.searchParams.get("offset") ?? 0)
  const offset = Number.isSafeInteger(requestedOffset) ? Math.max(requestedOffset, 0) : 0

  try {
    const [messages, count, unreadCount] = await Promise.all([
      prisma.feedbackMessage.findMany({
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: PAGE_SIZE,
      }),
      prisma.feedbackMessage.count(),
      prisma.feedbackMessage.count({ where: { isRead: false } }),
    ])

    return NextResponse.json({
      data: messages.map((row) => ({
        id: row.id,
        senderName: row.senderName,
        message: row.message,
        userId: row.userId,
        isRead: row.isRead,
        createdAt: row.createdAt.toISOString(),
      })),
      count,
      unreadCount,
      hasMore: offset + PAGE_SIZE < count,
    })
  } catch (error) {
    console.error("Admin feedback listing failed:", error)
    return NextResponse.json({ error: "Mesajları yükləmək olmadı." }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const authorizationError = await authorizeAdmin()
  if (authorizationError) return authorizationError

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !UUID_PATTERN.test(body.id) ||
    !("isRead" in body) ||
    typeof body.isRead !== "boolean"
  ) {
    return NextResponse.json({ error: "Mesaj məlumatları düzgün deyil." }, { status: 400 })
  }

  try {
    await prisma.feedbackMessage.update({
      where: { id: body.id },
      data: { isRead: body.isRead },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })
    }
    console.error("Admin feedback update failed:", error)
    return NextResponse.json({ error: "Mesajın statusunu dəyişmək olmadı." }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const authorizationError = await authorizeAdmin()
  if (authorizationError) return authorizationError

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Sorğu məlumatları düzgün deyil." }, { status: 400 })
  }
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !UUID_PATTERN.test(body.id)
  ) {
    return NextResponse.json({ error: "Mesaj məlumatları düzgün deyil." }, { status: 400 })
  }

  try {
    await prisma.feedbackMessage.delete({ where: { id: body.id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2025"
    ) {
      return NextResponse.json({ error: "Mesaj tapılmadı." }, { status: 404 })
    }
    console.error("Admin feedback deletion failed:", error)
    return NextResponse.json({ error: "Mesajı silmək olmadı." }, { status: 500 })
  }
}
