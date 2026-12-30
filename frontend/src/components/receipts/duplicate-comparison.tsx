"use client"

import { useCallback } from "react"
import { WarningText } from "@/components/field"
import { LinkButton } from "@/components/link-button"
import { Fact } from "@/components/receipts/receipt-details"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { CATEGORIES } from "@/lib/categories"
import { formatDate, formatMoney } from "@/lib/format"
import { getWarning } from "@/lib/receipts"
import type { Receipt, Transaction } from "@/lib/types"

type Side = {
  title: string
  merchant: string | null
  amount: number | null
  currency: string | null
  date: string | null
  category: Receipt["category"]
  href?: string
}

const fromReceipt = (receipt: Receipt): Omit<Side, "title" | "href"> => receipt

const fromTransaction = (transaction: Transaction): Side => ({
  ...transaction,
  currency: "IDR",
  title: "Saved transaction",
  href: `/transactions?id=${transaction.id}`,
})

// Shows this receipt next to the record that looks the same.
export function DuplicateComparison({ receipt }: { receipt: Receipt }) {
  const { duplicateReceiptId, duplicateTransactionId } = receipt
  // A saved transaction says the most, so compare with that one if there is one.
  const load = useCallback(async (): Promise<Side | null> => {
    if (duplicateTransactionId) return fromTransaction(await api.getTransaction(duplicateTransactionId))
    if (!duplicateReceiptId) return null
    const other = await api.getReceipt(duplicateReceiptId)
    return { ...fromReceipt(other), title: "Other receipt", href: `/receipts/${other.id}` }
  }, [duplicateReceiptId, duplicateTransactionId])
  const { data: other, error, reload } = useLoad(load)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Possible duplicate</CardTitle>
        <WarningText>{getWarning("POSSIBLE_DUPLICATE").message}</WarningText>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2">
          <ComparisonSide side={{ ...fromReceipt(receipt), title: "This receipt" }} />
          {error ? (
            <div role="alert" className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
              <p>We could not load the other record. {error}</p>
              <Button variant="outline" size="sm" onClick={reload}>
                Try again
              </Button>
            </div>
          ) : other === undefined ? (
            <Skeleton className="h-56 rounded-lg" />
          ) : other === null ? (
            <p className="rounded-lg bg-muted/50 p-3 text-sm">The other record was deleted.</p>
          ) : (
            <ComparisonSide side={other} />
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function ComparisonSide({ side }: { side: Side }) {
  return (
    <section className="space-y-3 rounded-lg bg-muted/50 p-3 text-sm">
      <h2 className="font-medium">{side.title}</h2>
      <dl className="space-y-3">
        <Fact label="Merchant">{side.merchant ?? "Unknown"}</Fact>
        <Fact label="Amount">
          {side.amount === null ? "Unknown" : formatMoney(side.amount, side.currency)}
        </Fact>
        <Fact label="Date">{side.date ? formatDate(side.date) : "Unknown"}</Fact>
        <Fact label="Category">{side.category ? CATEGORIES[side.category].label : "Unknown"}</Fact>
      </dl>
      {side.href && (
        <LinkButton href={side.href} size="sm">
          Open
        </LinkButton>
      )}
    </section>
  )
}
