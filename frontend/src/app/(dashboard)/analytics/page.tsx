import { Suspense } from "react"
import type { Metadata } from "next"
import { AnalyticsPageClient } from "@/components/analytics/analytics-page-client"

export const metadata: Metadata = { title: "Analytics" }

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Analytics</h1>
      <Suspense>
        <AnalyticsPageClient />
      </Suspense>
    </>
  )
}
