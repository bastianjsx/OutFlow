"use client"

import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  MailIcon,
  TagIcon,
} from "lucide-react"
import { ReceiptsToReview } from "@/components/dashboard/receipts-to-review"
import { RecentTransactions } from "@/components/dashboard/recent-transactions"
import { SpendingChart } from "@/components/dashboard/spending-chart"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { LinkButton } from "@/components/link-button"
import { CardSkeleton, RowsSkeleton, StatsSkeleton } from "@/components/skeletons"
import { StatCards } from "@/components/stat-cards"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { CATEGORIES } from "@/lib/categories"
import { formatMoney } from "@/lib/format"
import type { Summary } from "@/lib/types"

export function DashboardPageClient() {
  const summary = useLoad(api.getSummary)
  const gmail = useLoad(api.getGmailConnection)

  return (
    <>
      {gmail.data?.status === "NOT_CONNECTED" && <ConnectGmailCard />}
      {summary.error ? (
        <ErrorState message={summary.error} onRetry={summary.reload} />
      ) : !summary.data ? (
        <>
          <StatsSkeleton />
          <CardSkeleton />
          <RowsSkeleton />
        </>
      ) : (
        <>
          <RefreshFailed error={summary.refreshError} onRetry={summary.reload} />
          <SummaryCards summary={summary.data} />
          <div className="grid gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <SpendingChart monthly={summary.data.monthly} />
            </div>
            <ReceiptsToReview />
          </div>
          <RecentTransactions transactions={summary.data.recent} />
        </>
      )}
    </>
  )
}

function SummaryCards({ summary }: { summary: Summary }) {
  const { thisMonth, lastMonth, incomeThisMonth, byCategory } = summary
  const top = byCategory.reduce((best, item) => (item.total > best.total ? item : best))

  return (
    <StatCards
      stats={[
        {
          label: "Spent this month",
          value: formatMoney(thisMonth),
          note: compare(thisMonth, summary.lastMonthSoFar),
          icon: ArrowUpRightIcon,
          tone: "out",
        },
        { label: "Spent last month", value: formatMoney(lastMonth), icon: CalendarIcon },
        {
          label: "Income this month",
          value: formatMoney(incomeThisMonth),
          icon: ArrowDownLeftIcon,
          tone: "in",
        },
        {
          label: "Top category this month",
          value: top.total > 0 ? CATEGORIES[top.category].label : "None yet",
          note: top.total > 0 ? formatMoney(top.total) : undefined,
          icon: TagIcon,
        },
      ]}
    />
  )
}

// With the same days of last month. The whole month would make every new month look cheap.
function compare(thisMonth: number, lastMonthSoFar: number) {
  if (lastMonthSoFar === 0) return undefined
  const percent = Math.round((thisMonth / lastMonthSoFar - 1) * 100)
  if (percent === 0) return "Same as this time last month"
  return `${Math.abs(percent).toLocaleString("id-ID")}% ${percent < 0 ? "less" : "more"} than this time last month`
}

function ConnectGmailCard() {
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted">
          <MailIcon aria-hidden className="size-4 text-muted-foreground" />
        </div>
        <p className="text-sm">Connect Gmail to import receipts from your email.</p>
      </div>
      <LinkButton href="/settings?tab=email">
        Email Integration
      </LinkButton>
    </div>
  )
}
