import { NextResponse } from "next/server"
import { cookies } from "next/headers"
import { getAuthSession } from "@/lib/auth"
import { createClient } from "@/utils/supabase/server"

export async function GET() {
  const session = await getAuthSession()
  if (session?.user.role !== "admin") {
    return NextResponse.json({ error: "İcazə yoxdur." }, { status: 403 })
  }

  const supabase = createClient(await cookies())
  const { data: admins, error } = await supabase
    .from("profiles")
    .select("id, username, role, created_at")
    .eq("role", "admin")
    .order("created_at", { ascending: true })

  if (error) {
    console.error("Admin listing failed:", error)
    return NextResponse.json(
      { error: "Administratorları yükləmək olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json(
    (admins ?? []).map((admin) => ({
      id: admin.id,
      username: admin.username,
      role: admin.role,
      createdAt: admin.created_at,
    })),
  )
}
