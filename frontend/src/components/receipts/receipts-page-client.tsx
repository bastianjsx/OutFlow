"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { CategoryBadge } from "@/components/category"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { MerchantAvatar } from "@/components/merchant-avatar"
import { Pager } from "@/components/pager"
import { WarningBadges } from "@/components/receipts/receipt-badges"
import { RowsSkeleton } from "@/components/skeletons"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { formatDate, formatMoney } from "@/lib/format"
import type { Receipt, ReceiptStatus } from "@/lib/types"
import { cn } from "@/lib/utils"

const TABS: { id: string; label: string; status: ReceiptStatus; emptyTitle: string }[] = [
  { id: "review", label: "Needs review", status: "PENDING_REVIEW", emptyTitle: "Nothing to review" },
  { id: "confirmed", label: "Confirmed", status: "CONFIRMED", emptyTitle: "No confirmed receipts" },
  { id: "rejected", label: "Rejected", status: "REJECTED", emptyTitle: "No rejected receipts" },
  { id: "skipped", label: "Skipped", status: "SKIPPED", emptyTitle: "No skipped emails" },
]

export function ReceiptsPageClient() {
  const router = useRouter()
  const tabParam = useSearchParams().get("tab")
  const active = TABS.find((tab) => tab.id === tabParam) ?? TABS[0]

  return (
    <Tabs
      value={active.id}
      onValueChange={(id) => router.replace(`/receipts?tab=${id}`, { scroll: false })}
    >
      <div className="overflow-x-auto pb-1">
        <TabsList>
          {TABS.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      <TabsContent value={active.id}>
        <ReceiptList key={active.id} status={active.status} emptyTitle={active.emptyTitle} />
      </TabsContent>
    </Tabs>
  )
}

function ReceiptList({ status, emptyTitle }: { status: ReceiptStatus; emptyTitle: string }) {
  const [page, setPage] = useState(1)
  const load = useCallback(() => api.listReceipts({ status, page }), [status, page])
  const { data, error, isLoading, reload } = useLoad(load)

  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return <RowsSkeleton />
  if (data.items.length === 0) return <NoReceipts title={emptyTitle} />

  return (
    <div
      aria-busy={isLoading}
      className={cn("space-y-4 transition-opacity", isLoading && "opacity-60")}
    >
      <ReceiptCards receipts={data.items} />
      <ReceiptTable receipts={data.items} />
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
    </div>
  )
}

// Explains why the list is empty: Gmail is not connected, no sync yet, or really nothing.
function NoReceipts({ title }: { title: string }) {
  const router = useRouter()
  const { data, error, isLoading, reload } = useLoad(api.getGmailConnection)
  if (isLoading) return <RowsSkeleton />
  if (error || !data) return <ErrorState message={error ?? ""} onRetry={reload} />

  const openSettings = () => router.push("/settings?tab=email")
  if (data.status === "NOT_CONNECTED") {
    return (
      <EmptyState
        title={title}
        description="Gmail is not connected. Connect it to import receipts from your email."
        actionLabel="Connect Gmail"
        onAction={openSettings}
      />
    )
  }
  if (!data.lastSyncedAt) {
    return (
      <EmptyState
        title={title}
        description="Gmail is connected, but there was no complete sync yet. Start one to import receipts."
        actionLabel="Go to sync"
        onAction={openSettings}
      />
    )
  }
  return (
    <EmptyState
      variant="done"
      title={title}
      description="Sync your email to look for new receipts."
      actionLabel="Go to sync"
      onAction={openSettings}
    />
  )
}

const getName = (receipt: Receipt) => receipt.merchant ?? receipt.sender
const getDate = (receipt: Receipt) => (receipt.date ? formatDate(receipt.date) : "No date")
const getAmount = (receipt: Receipt) =>
  receipt.amount === null ? "No total" : formatMoney(receipt.amount, receipt.currency)

// Phones and small screens
function ReceiptCards({ receipts }: { receipts: Receipt[] }) {
  return (
    <ul className="space-y-2 lg:hidden">
      {receipts.map((receipt) => (
        <li key={receipt.id}>
          <Link
            href={`/receipts/${receipt.id}`}
            className="block space-y-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-center gap-3">
              <MerchantAvatar merchant={getName(receipt)} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{getName(receipt)}</span>
                <span className="block text-xs text-muted-foreground">{getDate(receipt)}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{getAmount(receipt)}</span>
            </span>
            <span className="flex flex-wrap gap-1.5">
              {receipt.category && <CategoryBadge category={receipt.category} />}
              <WarningBadges receipt={receipt} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

// Larger screens
function ReceiptTable({ receipts }: { receipts: Receipt[] }) {
  return (
    <div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 lg:block">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-3">Merchant</TableHead>
            <TableHead className="w-28">Date</TableHead>
            <TableHead className="w-40">Category</TableHead>
            <TableHead className="hidden w-52 xl:table-cell">Please check</TableHead>
            <TableHead className="w-36 pr-3 text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {receipts.map((receipt) => (
            // The link covers the whole row, and the keyboard can reach it.
            <TableRow key={receipt.id} className="relative">
              <TableCell className="pl-3">
                <div className="flex items-center gap-2.5">
                  <MerchantAvatar merchant={getName(receipt)} />
                  <div className="min-w-0">
                    <Link
                      href={`/receipts/${receipt.id}`}
                      className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                    >
                      {getName(receipt)}
                    </Link>
                    <p className="truncate text-xs text-muted-foreground">{receipt.subject}</p>
                    <div className="mt-1 flex flex-wrap gap-1 empty:hidden xl:hidden">
                      <WarningBadges receipt={receipt} />
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{getDate(receipt)}</TableCell>
              <TableCell>
                {receipt.category && <CategoryBadge category={receipt.category} />}
              </TableCell>
              <TableCell className="hidden xl:table-cell">
                <div className="flex flex-wrap gap-1">
                  <WarningBadges receipt={receipt} />
                </div>
              </TableCell>
              <TableCell className="pr-3 text-right font-semibold tabular-nums">
                {getAmount(receipt)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
