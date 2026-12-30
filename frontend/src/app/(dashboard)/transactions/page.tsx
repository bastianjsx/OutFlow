import { Suspense } from "react"
import type { Metadata } from "next"
import { TransactionsPageClient } from "@/components/transactions/transactions-page-client"

export const metadata: Metadata = { title: "Transactions" }

export default function Page() {
  return (
    <>
      <h1 className="sr-only">Transactions</h1>
      <Suspense>
        <TransactionsPageClient />
      </Suspense>
    </>
  )
}
