"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronRightIcon } from "lucide-react"
import { CategoryBadge } from "@/components/category"
import { EmptyState } from "@/components/empty-state"
import { LinkButton } from "@/components/link-button"
import { MerchantAvatar } from "@/components/merchant-avatar"
import { TransactionAmount } from "@/components/transaction-amount"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDate } from "@/lib/format"
import type { Transaction } from "@/lib/types"

export function RecentTransactions({ transactions }: { transactions: Transaction[] }) {
  const router = useRouter()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-semibold">Recent transactions</CardTitle>
        <CardAction>
          <LinkButton href="/transactions" size="sm">
            See all
            <ChevronRightIcon aria-hidden />
          </LinkButton>
        </CardAction>
      </CardHeader>
      <CardContent>
        {transactions.length === 0 ? (
          <EmptyState
            variant="transactions"
            actionLabel="Go to Transactions"
            onAction={() => router.push("/transactions")}
            className="py-8"
          />
        ) : (
          <ul className="-mx-2">
            {transactions.map((transaction) => (
              <li key={transaction.id}>
                <Link
                  href={`/transactions?id=${transaction.id}`}
                  className="flex items-center gap-3 rounded-lg p-2 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <MerchantAvatar merchant={transaction.merchant} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{transaction.merchant}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <CategoryBadge category={transaction.category} />
                      {formatDate(transaction.date)}
                    </span>
                  </span>
                  <TransactionAmount transaction={transaction} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
