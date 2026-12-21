import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"

export async function authClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  const store = await cookies()
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => store.set(name, value, options))
        } catch {
          // Server Components are read-only. Proxy and route handlers update cookies.
        }
      },
    },
  })
}
