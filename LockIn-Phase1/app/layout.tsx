import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "LockIn · Placement Planner",
  description: "Plan study around college and gym, then track what you actually do.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><head><link rel="preload" href="/lockin/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /><link rel="stylesheet" href="/lockin/app.css" /><link rel="icon" href="/lockin/icon.svg" /></head><body>{children}</body></html>
}
