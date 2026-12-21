import { NextResponse } from "next/server"
import { authClient } from "../../../lib/supabase"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const client = await authClient()
  const hash = url.searchParams.get("token_hash")
  const code = url.searchParams.get("code")
  if (client && hash && url.searchParams.get("type") === "email") {
    const { error } = await client.auth.verifyOtp({ token_hash: hash, type: "email" })
    if (!error) return NextResponse.redirect(new URL("/", url.origin))
  } else if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL("/", url.origin))
  }
  return NextResponse.redirect(new URL("/?auth=confirmation_failed", url.origin))
}
