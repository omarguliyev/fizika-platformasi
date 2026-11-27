import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"

// GET /api/users - list users (public, limited fields)
export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get("q")?.trim()

    const cookieStore = await cookies()
    const supabase = createClient(cookieStore)

    let q = supabase
      .from("profiles")
      .select("id, username, avatar_url, level, created_at")
      .order("created_at", { ascending: true })
      .limit(100)

    if (query) {
      q = q.ilike("username", `%${query}%`)
    }

    const { data: profiles, error } = await q

    if (error) {
      console.error("Error fetching users:", error)
      return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 })
    }

    const users = (profiles || []).map((profile: {
      id: string
      username: string
      avatar_url: string | null
      level: string | null
      created_at: string
    }) => ({
      id: profile.id,
      username: profile.username,
      avatarUrl: profile.avatar_url,
      level: profile.level,
      createdAt: profile.created_at,
    }))

    return NextResponse.json(users)
  } catch (error) {
    console.error("Error fetching users:", error)
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 })
  }
}

// POST /api/users - register a new user via Supabase Auth
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const username = typeof body.username === "string" ? body.username.trim() : ""
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
    const password = typeof body.password === "string" ? body.password : ""

    if (!/^[\p{L}\p{N}_-]{3,32}$/u.test(username)) {
      return NextResponse.json(
        { error: "İstifadəçi adı 3-32 simvol olmalıdır." },
        { status: 400 }
      )
    }
    if (!email || !email.includes("@") || password.length < 8) {
      return NextResponse.json(
        { error: "E-poçt düzgün olmalı və şifrə ən azı 8 simvoldan ibarət olmalıdır." },
        { status: 400 }
      )
    }

    const cookieStore = await cookies()
    const supabase = createClient(cookieStore)

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          username,
        },
      },
    })

    if (error) {
      if (
        error.code === "user_already_exists" ||
        error.message.includes("already registered")
      ) {
        return NextResponse.json(
          { error: "Bu e-poçt artıq qeydiyyatdan keçib." },
          { status: 409 }
        )
      }
      console.error("Supabase registration was rejected.")
      return NextResponse.json(
        { error: "Qeydiyyat mümkün olmadı. Məlumatları yoxlayıb yenidən cəhd edin." },
        { status: 400 }
      )
    }

    if (!data.user || data.user.identities?.length === 0) {
      return NextResponse.json(
        { error: "Bu e-poçt artıq qeydiyyatdan keçib." },
        { status: 409 }
      )
    }

    const verificationPending = !data.session
    return NextResponse.json(
      { id: data.user.id, username, email, verificationPending },
      { status: verificationPending ? 202 : 201 }
    )
  } catch (error) {
    console.error("User registration failed:", error)
    return NextResponse.json(
      { error: "Qeydiyyat zamanı xəta baş verdi." },
      { status: 500 }
    )
  }
}
