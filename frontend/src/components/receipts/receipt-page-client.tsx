"use client"

import { useCallback, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowLeftIcon } from "lucide-react"
import { ErrorState } from "@/components/error-state"
import { LinkButton } from "@/components/link-button"
import { StatusBadge } from "@/components/receipts/receipt-badges"
import { ReceiptDetails, ReceiptExtras } from "@/components/receipts/receipt-details"
import { ReceiptReviewForm } from "@/components/receipts/receipt-review-form"
import { CardSkeleton } from "@/components/skeletons"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import type { Receipt } from "@/lib/types"

export function ReceiptPageClient({ id }: { id: string }) {
  const load = useCallback(() => api.getReceipt(id), [id])
  const { data, error, reload } = useLoad(load)
  const params = useSearchParams()

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <LinkButton href={params.size > 0 ? `/receipts?${params}` : "/receipts"} variant="ghost" size="sm">
        <ArrowLeftIcon aria-hidden />
        All receipts
      </LinkButton>
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data ? (
        <LoadedReceipt loaded={data} />
      ) : (
        <CardSkeleton />
      )}
    </div>
  )
}

function LoadedReceipt({ loaded }: { loaded: Receipt }) {
  // Changes when you save, or when it was already confirmed or rejected somewhere else.
  const [receipt, setReceipt] = useState(loaded)

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="min-w-0 text-base font-semibold break-words">{receipt.subject}</h1>
            <StatusBadge status={receipt.status} />
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">From</dt>
              <dd className="mt-1 break-words">{receipt.sender}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Received</dt>
              <dd className="mt-1">{formatDateTime(receipt.receivedAt)}</dd>
            </div>
          </dl>
        </CardContent>
      </Card>
      {receipt.status === "PENDING_REVIEW" ? (
        <ReceiptReviewForm receipt={receipt} onChange={setReceipt} />
      ) : (
        <ReceiptDetails receipt={receipt} />
      )}
      <ReceiptExtras receipt={receipt} />
    </>
  )
}
