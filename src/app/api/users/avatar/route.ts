import { randomUUID } from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@/utils/supabase/server"
import { getAuthSession } from "@/lib/auth"

const imageExtensions: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
}

export async function POST(request: NextRequest) {
  const session = await getAuthSession()
  if (
    !session?.user?.id ||
    session.user.role !== "user"
  ) {
    return NextResponse.json(
      { error: "Profil şəkli dəyişmək üçün daxil olun." },
      { status: 401 },
    )
  }

  const cookieStore = await cookies()
  const supabase = createClient(cookieStore)

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()
  if (error || !user || user.id !== session.user.id) {
    return NextResponse.json(
      { error: "Profil şəkli dəyişmək üçün daxil olun." },
      { status: 401 },
    )
  }

  const formData = await request.formData()
  const file = formData.get("file")
  if (!(file instanceof File) || !imageExtensions[file.type]) {
    return NextResponse.json(
      { error: "JPG, PNG və ya WebP şəkli seçin." },
      { status: 400 },
    )
  }
  if (file.size === 0 || file.size > 4 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Şəklin ölçüsü 4 MB-dan kiçik olmalıdır." },
      { status: 413 },
    )
  }

  const filename = `${randomUUID()}${imageExtensions[file.type]}`
  const path = `${user.id}/${filename}`

  const { error: uploadError } = await supabase.storage
    .from("profile-pictures")
    .upload(path, file, {
      contentType: file.type,
      upsert: true,
    })

  if (uploadError) {
    console.error("Avatar upload error:", uploadError)
    return NextResponse.json(
      { error: "Profil şəklini yükləmək olmadı." },
      { status: 500 },
    )
  }

  const { data: urlData } = supabase.storage
    .from("profile-pictures")
    .getPublicUrl(path)

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: urlData.publicUrl })
    .eq("id", user.id)

  if (updateError) {
    console.error("Profile update error:", updateError)
    return NextResponse.json(
      { error: "Profilə şəkli əlavə etmək olmadı." },
      { status: 500 },
    )
  }

  return NextResponse.json({ avatarUrl: urlData.publicUrl }, { status: 201 })
}

export async function DELETE() {
  const session = await getAuthSession()
  if (!session?.user?.id || session.user.role !== "user") {
    return NextResponse.json(
      { error: "Profil şəklini silmək üçün daxil olun." },
      { status: 401 },
    )
  }

  const supabase = createClient(await cookies())
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user || user.id !== session.user.id) {
    return NextResponse.json(
      { error: "Profil şəklini silmək üçün daxil olun." },
      { status: 401 },
    )
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle()
  if (profileError) {
    console.error("Could not load profile avatar before removal:", profileError)
    return NextResponse.json(
      { error: "Profil şəklini tapmaq olmadı." },
      { status: 500 },
    )
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: null })
    .eq("id", user.id)
  if (updateError) {
    console.error("Could not remove profile avatar:", updateError)
    return NextResponse.json(
      { error: "Profil şəklini silmək olmadı." },
      { status: 500 },
    )
  }

  let warning: string | undefined
  const avatarUrl = profile?.avatar_url
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (avatarUrl && supabaseUrl) {
    try {
      const imageUrl = new URL(avatarUrl)
      const expectedOrigin = new URL(supabaseUrl).origin
      const objectPrefix = "/storage/v1/object/public/profile-pictures/"
      if (imageUrl.origin === expectedOrigin && imageUrl.pathname.startsWith(objectPrefix)) {
        const path = decodeURIComponent(imageUrl.pathname.slice(objectPrefix.length))
        if (path.startsWith(`${user.id}/`)) {
          const { error: removeError } = await supabase.storage
            .from("profile-pictures")
            .remove([path])
          if (removeError) {
            console.error("Could not remove stored profile avatar:", removeError)
            warning = "Şəkil profildən silindi, amma yaddaşdakı faylı silmək olmadı."
          }
        }
      }
    } catch (error) {
      console.error("Could not parse stored profile avatar URL:", error)
      warning = "Şəkil profildən silindi, amma yaddaşdakı fayl yoxlanıla bilmədi."
    }
  }

  return NextResponse.json({ avatarUrl: null, ...(warning ? { warning } : {}) })
}
