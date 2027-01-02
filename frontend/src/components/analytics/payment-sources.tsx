import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { transactionsLink } from "@/lib/filters"
import { formatMoney, formatMonthName } from "@/lib/format"
import type { Summary } from "@/lib/types"

const MAX_ROWS = 8

// One bar for each source. Every bar has its amount beside it, so it needs no axis or tooltip.
export function PaymentSources({ summary }: { summary: Summary }) {
  const { byPaymentMethod, thisMonth } = summary
  const month = summary.monthly[summary.monthly.length - 1].month
  const shown = byPaymentMethod.slice(0, byPaymentMethod.length > MAX_ROWS ? MAX_ROWS - 1 : MAX_ROWS)
  const rest = byPaymentMethod.slice(shown.length)
  const restTotal = rest.reduce((sum, item) => sum + item.total, 0)
  const largest = Math.max(restTotal, ...shown.map((item) => item.total))

  return (
    <Card className="min-w-0 xl:col-span-2">
      <CardHeader>
        <CardTitle className="font-semibold">Spending by payment source</CardTitle>
        <CardDescription>
          {formatMonthName(month)}. Top-ups and transfers are not included. Click a source to see its transactions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {byPaymentMethod.length === 0 ? (
          <EmptyState
            variant="chart"
            title="No spending in this month"
            description="Add a transaction or confirm a receipt to see how you paid."
          />
        ) : (
          <ul className="-mx-2 space-y-1 text-sm">
            {shown.map(({ paymentMethod, total }) => (
              <li key={paymentMethod ?? ""}>
                <Link
                  href={transactionsLink(month, { paidWith: paymentMethod ?? "" })}
                  className="block rounded-lg px-2 py-1.5 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Bar name={paymentMethod} total={total} largest={largest} sum={thisMonth} />
                </Link>
              </li>
            ))}
            {rest.length > 0 && (
              <li className="px-2 py-1.5">
                <Bar name={`${rest.length} other sources`} total={restTotal} largest={largest} sum={thisMonth} />
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function Bar({
  name,
  total,
  largest,
  sum,
}: {
  name: string | null
  total: number
  largest: number
  sum: number
}) {
  const percent = Math.round((total / sum) * 100)
  return (
    <span className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[8rem_minmax(0,1fr)_11rem]">
      <span className={name ? "truncate" : "truncate text-muted-foreground"} title={name ?? undefined}>
        {name ?? "Not filled in"}
      </span>
      <span aria-hidden className="order-last col-span-2 sm:order-none sm:col-span-1">
        <span
          className={`block h-3 min-w-0.5 rounded-r-sm ${name ? "bg-primary" : "bg-muted-foreground/40"}`}
          style={{ width: `${(total / largest) * 100}%` }}
        />
      </span>
      <span className="flex justify-end gap-3 whitespace-nowrap tabular-nums">
        <span className="font-medium">{formatMoney(total)}</span>
        <span className="w-9 text-right text-muted-foreground">{percent < 1 ? "<1" : percent}%</span>
      </span>
    </span>
  )
}
