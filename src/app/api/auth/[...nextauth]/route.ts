import { NextResponse } from "next/server"

function handleRemovedNextAuthEndpoint() {
  return NextResponse.json(
    { error: "Authentication is managed by Supabase." },
    { status: 410 },
  )
}

export const GET = handleRemovedNextAuthEndpoint
export const POST = handleRemovedNextAuthEndpoint
