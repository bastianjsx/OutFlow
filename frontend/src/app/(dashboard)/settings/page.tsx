import { Suspense } from "react"
import type { Metadata } from "next"
import { SettingsPageClient } from "@/components/settings/settings-page-client"

export const metadata: Metadata = { title: "Settings" }

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Settings</h1>
      <Suspense>
        <SettingsPageClient />
      </Suspense>
    </>
  )
}
