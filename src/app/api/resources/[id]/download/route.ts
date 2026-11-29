import { cookies } from "next/headers"
import { NextRequest, NextResponse } from "next/server"
import { getAuthSession } from "@/lib/auth"
import { RESOURCE_BUCKET } from "@/lib/resource-upload"
import { createClient } from "@/utils/supabase/server"
import { createServiceClient } from "@/utils/supabase/service"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getAuthSession()
  const { id } = await params
  const shouldDownload = request.nextUrl.searchParams.get("download") === "1"
  const supabase = createClient(await cookies())
  let query = supabase
    .from("resources")
    .select("file_url")
    .eq("id", id)
  if (session?.user.role !== "admin") query = query.eq("is_published", true)

  const { data: resource, error } = await query.maybeSingle()
  if (error) {
    console.error("Resource lookup failed:", error)
    return NextResponse.json(
      { error: "Resurs faylını yükləmək olmadı." },
      { status: 500 },
    )
  }
  if (!resource?.file_url) {
    return NextResponse.json({ error: "Resurs faylı tapılmadı." }, { status: 404 })
  }

  if (/^https?:\/\//i.test(resource.file_url)) {
    const fileUrl = new URL(resource.file_url)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const isPublicResourceUrl = supabaseUrl
      && fileUrl.origin === new URL(supabaseUrl).origin
      && fileUrl.pathname.startsWith(
        `/storage/v1/object/public/${RESOURCE_BUCKET}/`,
      )
    if (shouldDownload && isPublicResourceUrl) {
      fileUrl.searchParams.set("download", "")
    }
    return NextResponse.redirect(fileUrl)
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Public file delivery is not configured on the server." },
      { status: 503 },
    )
  }

  const serviceClient = createServiceClient()
  const storage = serviceClient.storage.from(RESOURCE_BUCKET)
  const { data, error: signingError } = shouldDownload
    ? await storage.createSignedUrl(resource.file_url, 60, { download: true })
    : await storage.createSignedUrl(resource.file_url, 60)
  if (signingError) {
    console.error("Resource download URL creation failed:", signingError)
    return NextResponse.json(
      { error: "Resurs faylını hazırlamaq olmadı." },
      { status: 500 },
    )
  }
  return NextResponse.redirect(data.signedUrl)
}
