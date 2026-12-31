"use client"

import { useCallback, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { CheckIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"
import { CategoryBadge } from "@/components/category"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState } from "@/components/empty-state"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { LinkButton } from "@/components/link-button"
import { MerchantAvatar } from "@/components/merchant-avatar"
import { Pager } from "@/components/pager"
import { WarningBadges } from "@/components/receipts/receipt-badges"
import { useSession } from "@/components/session-provider"
import { RowsSkeleton } from "@/components/skeletons"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import { api, ApiError, errorMessage } from "@/lib/api"
import { formatDate, formatMoney } from "@/lib/format"
import { hasAllDetails } from "@/lib/receipts"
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

type Order = "desc" | "asc"

const ORDER_OPTIONS: { value: Order; label: string }[] = [
  { value: "desc", label: "Newest first" },
  { value: "asc", label: "Oldest first" },
]

// What the rows need for selecting and confirming. Only used under "Needs review".
type Review = {
  isSelected: (id: string) => boolean
  onSelect: (id: string, isSelected: boolean) => void
  busyId: string | null
  isBusy: boolean
  onConfirm: (receipt: Receipt) => void
}

const countReceipts = (count: number) => `${count} ${count === 1 ? "receipt" : "receipts"}`

function ReceiptList({ status, emptyTitle }: { status: ReceiptStatus; emptyTitle: string }) {
  const { refreshPendingCount } = useSession()
  // In the address, so they are still there after a refresh or "Back".
  const params = useSearchParams()
  const order: Order = params.get("order") === "asc" ? "asc" : "desc"
  const pageParam = Number(params.get("page"))
  const page = Number.isInteger(pageParam) && pageParam >= 1 && pageParam <= 100_000 ? pageParam : 1
  const search = params.size > 0 ? `?${params}` : ""
  // "all" also covers the receipts on the other pages.
  const [selected, setSelected] = useState<ReadonlySet<string> | "all">(new Set<string>())
  const [busyId, setBusyId] = useState<string | null>(null)
  const [duplicate, setDuplicate] = useState<Receipt | null>(null)
  const [isAsking, setIsAsking] = useState(false)
  const load = useCallback(() => api.listReceipts({ status, order, page }), [status, order, page])
  const { data, error, refreshError, isLoading, reload } = useLoad(load)

  function setPage(next: number, nextOrder = order) {
    const address = new URLSearchParams(params)
    if (next > 1) address.set("page", String(next))
    else address.delete("page")
    if (nextOrder === "asc") address.set("order", "asc")
    else address.delete("order")
    window.history.replaceState(null, "", address.size > 0 ? `?${address}` : window.location.pathname)
  }

  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return <RowsSkeleton />
  if (data.total === 0) return <NoReceipts title={emptyTitle} />

  const pageIds = data.items.map((receipt) => receipt.id)
  const selectedCount = selected === "all" ? data.total : selected.size
  const isSelected = (id: string) => selected === "all" || selected.has(id)
  const isPageSelected = pageIds.length > 0 && pageIds.every(isSelected)

  function select(ids: string[], isOn: boolean) {
    // After "all", continue with only the receipts you can see.
    const next = new Set(selected === "all" ? pageIds : selected)
    for (const id of ids) {
      if (isOn) next.add(id)
      else next.delete(id)
    }
    setSelected(next)
  }

  function refresh() {
    refreshPendingCount()
    reload()
  }

  async function confirmOne(receipt: Receipt) {
    try {
      await api.confirmReceipt(receipt.id)
      toast.success(`${getName(receipt)} saved as a transaction`)
    } catch (failure) {
      // 409: already reviewed, for example in another tab. The list then only needs a refresh.
      if (!(failure instanceof ApiError && failure.status === 409)) throw failure
      toast.info("This receipt was already reviewed.")
    }
    if (selected !== "all") select([receipt.id], false)
    // This was the only receipt on the last page.
    if (pageIds.length === 1 && page > 1) setPage(page - 1)
    refresh()
  }

  async function confirmQuickly(receipt: Receipt) {
    if (receipt.flags.includes("POSSIBLE_DUPLICATE")) {
      setDuplicate(receipt)
      return
    }
    setBusyId(receipt.id)
    try {
      await confirmOne(receipt)
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
    setBusyId(null)
  }

  async function confirmSelected() {
    const { confirmed, left } = await api.confirmReceipts(
      selected === "all" ? { all: true } : { ids: [...selected] }
    )
    if (confirmed > 0) toast.success(`${countReceipts(confirmed)} saved as transactions`)
    if (left > 0) {
      toast.info(`${countReceipts(left)} left for you to check`, {
        description: "Details are missing, or the purchase may already be saved.",
      })
    }
    setSelected(new Set())
    setPage(1)
    refresh()
  }

  const review: Review | undefined =
    status === "PENDING_REVIEW"
      ? {
          isSelected,
          onSelect: (id, isOn) => select([id], isOn),
          busyId,
          isBusy: busyId !== null || isLoading,
          onConfirm: confirmQuickly,
        }
      : undefined

  return (
    <div
      aria-busy={isLoading}
      className={cn("space-y-4 transition-opacity", isLoading && "opacity-60")}
    >
      <RefreshFailed error={refreshError} onRetry={reload} />
      {review && (
        <p className="text-sm text-muted-foreground">
          Receipts you do not review within 7 days are confirmed automatically. Receipts with missing
          details and possible duplicates keep waiting for you.
        </p>
      )}
      <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2">
        {review && (
          <>
            <label className="flex cursor-pointer items-center gap-2 pl-3 text-sm">
              <Checkbox
                checked={isPageSelected}
                indeterminate={!isPageSelected && selectedCount > 0}
                onCheckedChange={(isOn) => select(pageIds, isOn)}
              />
              {selectedCount > 0 ? `${selectedCount} selected` : "Select page"}
            </label>
            {selected !== "all" && isPageSelected && data.total > selectedCount && (
              <Button variant="link" size="sm" onClick={() => setSelected("all")}>
                Select all {data.total}
              </Button>
            )}
            {selectedCount > 0 && (
              <>
                <Button size="sm" disabled={review.isBusy} onClick={() => setIsAsking(true)}>
                  <CheckIcon aria-hidden />
                  Confirm selected
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                  Clear
                </Button>
              </>
            )}
          </>
        )}
        <Select
          items={ORDER_OPTIONS}
          value={order}
          onValueChange={(value) => {
            if (value) setPage(1, value)
          }}
        >
          <SelectTrigger aria-label="Sort by date" className="ml-auto">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ORDER_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <ReceiptCards receipts={data.items} review={review} search={search} />
      <ReceiptTable receipts={data.items} review={review} search={search} />
      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />

      <ConfirmDialog
        open={isAsking}
        onOpenChange={setIsAsking}
        title={`Confirm ${countReceipts(selectedCount)}?`}
        description="They are saved as transactions. Receipts with missing details and possible duplicates are left for you to check."
        confirmLabel="Confirm"
        onConfirm={confirmSelected}
      />
      <ConfirmDialog
        open={duplicate !== null}
        onOpenChange={(open) => !open && setDuplicate(null)}
        title="Save it anyway?"
        description="This may already be saved. If you confirm, you may count the same purchase twice."
        confirmLabel="Yes, save it"
        onConfirm={async () => {
          if (duplicate) await confirmOne(duplicate)
        }}
      />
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

// "relative" keeps these above the link that covers the whole row.
function SelectReceipt({ receipt, review }: { receipt: Receipt; review: Review }) {
  return (
    <Checkbox
      aria-label={`Select ${getName(receipt)}`}
      className="relative z-10"
      checked={review.isSelected(receipt.id)}
      onCheckedChange={(isOn) => review.onSelect(receipt.id, isOn)}
    />
  )
}

function QuickConfirm({
  receipt,
  review,
  search,
}: {
  receipt: Receipt
  review: Review
  search: string
}) {
  if (!hasAllDetails(receipt)) {
    return (
      <span className="relative z-10">
        <LinkButton
          href={`/receipts/${receipt.id}${search}`}
          variant="ghost"
          size="sm"
          aria-label={`Fill in ${getName(receipt)}`}
        >
          Fill in
        </LinkButton>
      </span>
    )
  }
  return (
    <Button
      variant="outline"
      size="sm"
      className="relative z-10"
      disabled={review.isBusy}
      aria-label={`Confirm ${getName(receipt)}`}
      onClick={() => review.onConfirm(receipt)}
    >
      {review.busyId === receipt.id ? (
        <Loader2Icon aria-hidden className="animate-spin" />
      ) : (
        <CheckIcon aria-hidden />
      )}
      Confirm
    </Button>
  )
}

// "search" takes the page and order along, so you come back to the same list.
type RowsProps = { receipts: Receipt[]; review?: Review; search: string }

// Phones and small screens
function ReceiptCards({ receipts, review, search }: RowsProps) {
  return (
    <ul className="space-y-2 lg:hidden">
      {receipts.map((receipt) => (
        // The link covers the whole card, and the keyboard can reach it.
        <li
          key={receipt.id}
          className="relative space-y-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
        >
          <div className="flex items-center gap-3">
            {review && <SelectReceipt receipt={receipt} review={review} />}
            <MerchantAvatar merchant={getName(receipt)} />
            <div className="min-w-0 flex-1">
              <Link
                href={`/receipts/${receipt.id}${search}`}
                className="block truncate font-medium outline-none after:absolute after:inset-0"
              >
                {getName(receipt)}
              </Link>
              <p className="text-xs text-muted-foreground">{getDate(receipt)}</p>
            </div>
            <p className="font-semibold whitespace-nowrap tabular-nums">{getAmount(receipt)}</p>
          </div>
          <div className="flex items-end justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {receipt.category && <CategoryBadge category={receipt.category} />}
              <WarningBadges receipt={receipt} />
            </div>
            {review && <QuickConfirm receipt={receipt} review={review} search={search} />}
          </div>
        </li>
      ))}
    </ul>
  )
}

// Larger screens
function ReceiptTable({ receipts, review, search }: RowsProps) {
  return (
    <div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 lg:block">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            {review && (
              <TableHead className="w-9 pl-3">
                <span className="sr-only">Select</span>
              </TableHead>
            )}
            <TableHead className="pl-3">Merchant</TableHead>
            <TableHead className="w-28">Date</TableHead>
            <TableHead className="w-40">Category</TableHead>
            <TableHead className="hidden w-52 xl:table-cell">Please check</TableHead>
            <TableHead className="w-36 pr-3 text-right">Amount</TableHead>
            {review && (
              <TableHead className="w-28">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {receipts.map((receipt) => (
            // The link covers the whole row, and the keyboard can reach it.
            <TableRow key={receipt.id} className="relative">
              {review && (
                <TableCell className="pl-3">
                  <SelectReceipt receipt={receipt} review={review} />
                </TableCell>
              )}
              <TableCell className="pl-3">
                <div className="flex items-center gap-2.5">
                  <MerchantAvatar merchant={getName(receipt)} />
                  <div className="min-w-0">
                    <Link
                      href={`/receipts/${receipt.id}${search}`}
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
              {review && (
                <TableCell className="pr-3 text-right">
                  <QuickConfirm receipt={receipt} review={review} search={search} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
