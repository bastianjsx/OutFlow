"use client"

import { useCallback } from "react"
import Link from "next/link"
import { ChevronRightIcon } from "lucide-react"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { LinkButton } from "@/components/link-button"
import { MerchantAvatar } from "@/components/merchant-avatar"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { formatDate, formatMoney } from "@/lib/format"

const SHOWN = 4

export function ReceiptsToReview() {
  const load = useCallback(() => api.listReceipts({ status: "PENDING_REVIEW", pageSize: SHOWN }), [])
  const { data, error, reload } = useLoad(load)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Receipts to review</CardTitle>
        {data && !error && (
          <CardDescription>
            {data.total} {data.total === 1 ? "receipt is" : "receipts are"} waiting
          </CardDescription>
        )}
        <CardAction>
          <LinkButton href="/receipts" size="sm">
            Open
            <ChevronRightIcon aria-hidden />
          </LinkButton>
        </CardAction>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorState message={error} onRetry={reload} className="py-6 ring-0" />
        ) : !data ? (
          <Skeleton className="h-48 rounded-lg" />
        ) : data.items.length === 0 ? (
          <EmptyState
            variant="done"
            title="Nothing to review"
            description="New receipts from your email appear here."
            className="py-6"
          />
        ) : (
          <ul className="-mx-2">
            {data.items.map((receipt) => (
              <li key={receipt.id}>
                <Link
                  href={`/receipts/${receipt.id}`}
                  className="flex items-center gap-3 rounded-lg p-2 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <MerchantAvatar merchant={receipt.merchant ?? receipt.sender} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {receipt.merchant ?? receipt.sender}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {receipt.date ? formatDate(receipt.date) : "No date"}
                    </span>
                  </span>
                  <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                    {receipt.amount === null
                      ? "No total"
                      : formatMoney(receipt.amount, receipt.currency)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
