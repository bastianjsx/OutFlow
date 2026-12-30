import { Suspense } from "react"
import type { Metadata } from "next"
import { ReceiptsPageClient } from "@/components/receipts/receipts-page-client"

export const metadata: Metadata = { title: "Receipts" }

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Receipts</h1>
      <Suspense>
        <ReceiptsPageClient />
      </Suspense>
    </>
  )
}
