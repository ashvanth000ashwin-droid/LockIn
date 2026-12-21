import { NextResponse } from "next/server"
import { authClient } from "../../../lib/supabase"

const json = (body: unknown, status = 200) => NextResponse.json(body, {
  status, headers: { "Cache-Control": "private, no-store" },
})

export async function POST(request: Request) {
  const origin = request.headers.get("origin")
  const requestOrigin = new URL(request.url)
  // Next.js may use its internal hostname in request.url. Match the browser's
  // actual Host header while retaining the request protocol and exact-origin check.
  requestOrigin.host = request.headers.get("host") ?? requestOrigin.host
  if (process.env.VERCEL === "1") requestOrigin.protocol = "https:"
  if (origin !== requestOrigin.origin) return json({ error: "Request origin was rejected." }, 403)
  const client = await authClient()
  if (!client) return json({ error: "Configure Supabase to use cloud storage." }, 503)
  let body
  try {
    if (Number(request.headers.get("content-length")) > 3_500_000) return json({ error: "Request is too large." }, 413)
    const raw = await request.text()
    if (Buffer.byteLength(raw) > 3_500_000) return json({ error: "Request is too large." }, 413)
    body = JSON.parse(raw)
    if (raw.length > 60000 && !["backup_preview","backup_restore"].includes(body?.action)) return json({ error: "Request is too large." }, 413)
  } catch {
    return json({ error: "Invalid request." }, 400)
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request." }, 400)
  if (body.action === "login" || body.action === "signup") {
    const email = String(body.email ?? "").trim()
    const password = String(body.password ?? "")
    if (!email || email.length > 254 || !password || password.length > 256) return json({ error: "Enter an email and password." }, 400)
    const result = body.action === "signup"
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: new URL("/auth/confirm", origin).href } })
      : await client.auth.signInWithPassword({ email, password })
    if (result.error) return json({ error: result.error.message }, 400)
    return json({ signedIn: !!result.data.session })
  }
  if (body.action === "logout") {
    const { error } = await client.auth.signOut({ scope: "local" })
    return error ? json({ error: error.message }, 400) : json({ ok: true })
  }
  const { data: { user } } = await client.auth.getUser()
  if (!user) return json({ error: "Sign in to continue." }, 401)
  const { action, ...payload } = body
  if (typeof action !== "string") return json({ error: "Invalid action." }, 400)
  let rpc = "lockin_action"
  let operation = action
  for (const prefix of ["learning","planner","reporting","backup"]) {
    if (!action.startsWith(prefix+"_")) continue
    rpc = "lockin_"+prefix+"_action"
    operation = action.slice(prefix.length+1)
    break
  }
  const { data, error } = await client.rpc(rpc, { action: operation, payload })
  if (error) {
    if (error.code === "P0001") return json({ error: error.message }, 400)
    if (error.code === "23505") return json({ error: "A record already exists. Reload and try again." }, 409)
    if (error.code?.startsWith("22") || error.code?.startsWith("23")) return json({ error: "Check the form or backup records and try again." }, 400)
    console.error("LockIn database request failed", error.code)
    return json({ error: "Couldn't save or load your workspace. Check the database configuration and retry." }, 500)
  }
  return json(data)
}
