import { CategoryBadge } from "@/components/category"
import { LinkButton } from "@/components/link-button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate, formatMoney } from "@/lib/format"
import { getSkipReason } from "@/lib/receipts"
import type { Receipt } from "@/lib/types"

const EXPLANATIONS: Record<Receipt["status"], (receipt: Receipt) => string> = {
  PENDING_REVIEW: () => "",
  CONFIRMED: () => "You confirmed this receipt. It is saved as a transaction.",
  REJECTED: () => "You rejected this receipt. It is not saved as a transaction.",
  SKIPPED: (receipt) => `${getSkipReason(receipt.skipReason)} We skipped it.`,
  FAILED: () => "We could not read this email.",
}

// A receipt that you cannot change any more.
export function ReceiptDetails({ receipt }: { receipt: Receipt }) {
  const isDeleted = receipt.status === "CONFIRMED" && !receipt.transactionId
  return (
    <Card>
      <CardHeader>
        <CardTitle>Receipt</CardTitle>
        <p className="text-sm text-muted-foreground">
          {isDeleted
            ? "You confirmed this receipt, but its transaction was deleted later."
            : EXPLANATIONS[receipt.status](receipt)}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <ReceiptFacts receipt={receipt} />
        {receipt.transactionId && (
          <LinkButton href={`/transactions?id=${receipt.transactionId}`}>
            Open transaction
          </LinkButton>
        )}
      </CardContent>
    </Card>
  )
}

function ReceiptFacts({ receipt }: { receipt: Receipt }) {
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      <Fact label="Merchant">{receipt.merchant ?? "Unknown"}</Fact>
      <Fact label="Amount">
        {receipt.amount === null ? "Unknown" : formatMoney(receipt.amount, receipt.currency)}
      </Fact>
      {receipt.amountIdr !== null && (
        <Fact label="Amount in rupiah">{formatMoney(receipt.amountIdr)}</Fact>
      )}
      <Fact label="Date">{receipt.date ? formatDate(receipt.date) : "Unknown"}</Fact>
      <Fact label="Category">
        {receipt.category ? <CategoryBadge category={receipt.category} /> : "Unknown"}
      </Fact>
      {receipt.description && <Fact label="Description">{receipt.description}</Fact>}
    </dl>
  )
}

export function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium break-words">{children}</dd>
    </div>
  )
}

// What we found in the email but cannot be changed here.
export function ReceiptExtras({ receipt }: { receipt: Receipt }) {
  const { transactionRef, paymentMethod, items, currency } = receipt
  if (!transactionRef && !paymentMethod && !items?.length) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>From the email</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {(transactionRef || paymentMethod) && (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {transactionRef && <Fact label="Reference number">{transactionRef}</Fact>}
            {paymentMethod && <Fact label="Payment method">{paymentMethod}</Fact>}
          </dl>
        )}
        {Boolean(items?.length) && (
          <div>
            <h2 className="text-xs text-muted-foreground">Items</h2>
            <ul className="mt-1 divide-y text-sm">
              {items?.map((item, index) => (
                <li key={index} className="flex justify-between gap-4 py-2">
                  <span className="min-w-0 break-words">
                    {item.quantity !== 1 && (
                      <span className="text-muted-foreground">{item.quantity} × </span>
                    )}
                    {item.name}
                  </span>
                  {item.price !== null && (
                    <span className="whitespace-nowrap tabular-nums">
                      {formatMoney(item.price, currency)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
