import Script from "next/script"
import { authClient } from "../lib/supabase"

export default async function Home() {
  const client = await authClient()
  const user = client ? (await client.auth.getUser()).data.user : null
  return <>
    <div id="app" data-configured={String(!!client)} data-email={user?.email ?? ""} data-user={user?.id ?? ""}>
      <div className="boot" role="status">Loading LockIn…</div>
    </div>
    <noscript>Enable JavaScript to use LockIn.</noscript>
    <Script src="/lockin/app.mjs" type="module" strategy="afterInteractive" />
  </>
}
