import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

export async function PATCH(request: Request) {
  const session = await getAuthSession()
  if (!session?.user.id || session.user.role !== "user") {
    return NextResponse.json(
      { error: "İstifadəçi adını dəyişmək üçün daxil olun." },
      { status: 401 },
    )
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

  const username =
    typeof body === "object" && body !== null && "username" in body &&
    typeof body.username === "string"
      ? body.username.trim()
      : ""
  if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) {
    return NextResponse.json(
      {
        error:
          "İstifadəçi adı 3-32 simvol olmalı və yalnız hərf, rəqəm, _ və ya - içərməlidir.",
      },
      { status: 400 },
    )
  }

  const supabase = createClient(await cookies())
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user || user.id !== session.user.id) {
    return NextResponse.json(
      { error: "İstifadəçi adını dəyişmək üçün yenidən daxil olun." },
      { status: 401 },
    )
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .update({ username, updated_at: new Date().toISOString() })
    .eq("id", user.id)
    .select("username")
    .maybeSingle()

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "Bu istifadəçi adı artıq istifadə olunur." },
        { status: 409 },
      )
    }
    console.error("Could not update profile username:", {
      code: error.code,
      message: error.message,
    })
    return NextResponse.json(
      { error: "İstifadəçi adını dəyişmək mümkün olmadı." },
      { status: 500 },
    )
  }

  if (!profile) {
    return NextResponse.json(
      { error: "İstifadəçi profili tapılmadı." },
      { status: 404 },
    )
  }

  return NextResponse.json({ username: profile.username })
}
