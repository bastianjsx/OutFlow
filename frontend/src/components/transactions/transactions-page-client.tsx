"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowDownLeftIcon, ArrowUpRightIcon, HashIcon, PlusIcon, TrendingUpIcon } from "lucide-react"
import { toast } from "sonner"
import { EmptyState } from "@/components/empty-state"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { Pager } from "@/components/pager"
import { RowsSkeleton, StatsSkeleton } from "@/components/skeletons"
import { StatCards } from "@/components/stat-cards"
import { ExportMenu } from "@/components/transactions/export-menu"
import { TransactionFilters } from "@/components/transactions/transaction-filters"
import { TransactionFormDialog } from "@/components/transactions/transaction-form-dialog"
import { TransactionTable } from "@/components/transactions/transaction-table"
import { Button } from "@/components/ui/button"
import { useDebounced } from "@/hooks/use-debounced"
import { useLoad } from "@/hooks/use-load"
import { api, errorMessage } from "@/lib/api"
import {
  fromAddress,
  hasFilters,
  NO_FILTERS,
  toAddress,
  type Filters,
  type View,
} from "@/lib/filters"
import { formatMoney } from "@/lib/format"
import type { Transaction, TransactionFilterQuery } from "@/lib/types"
import { cn } from "@/lib/utils"

function toQuery(filters: Filters): TransactionFilterQuery {
  const [sortBy, order] = filters.sort.split("-") as ["date" | "amount", "asc" | "desc"]
  // While you type a year, the input gives dates such as 0002-01-01. Ignore those.
  const day = (value: string) => (value >= "1900-01-01" ? value : undefined)
  return {
    search: filters.search.trim(),
    category: filters.category === "all" ? undefined : filters.category,
    paymentMethod: filters.paidWith || undefined,
    withoutPaymentMethod: filters.paidWith === "" ? "true" : undefined,
    from: day(filters.from),
    to: day(filters.to),
    sortBy,
    order,
  }
}

// Changes the address without loading the page again. "id" opens one transaction.
function setAddress(filters: string, id: string | null) {
  const params = new URLSearchParams(filters)
  if (id) params.set("id", id)
  window.history.replaceState(null, "", params.size > 0 ? `?${params}` : window.location.pathname)
}

function withoutId(params: URLSearchParams) {
  const rest = new URLSearchParams(params)
  rest.delete("id")
  return rest.toString()
}

// Keeps the filters in the address too, so they are still there after a refresh or "Back".
function useView() {
  const params = useSearchParams()
  const [view, setView] = useState<View>(() => fromAddress(params))
  const settledView = useDebounced(view)
  const lastAddress = useRef(withoutId(params))

  useEffect(() => {
    const address = toAddress(settledView)
    if (address === lastAddress.current) return
    lastAddress.current = address
    setAddress(address, new URLSearchParams(window.location.search).get("id"))
  }, [settledView])

  // Somebody else changed the address, for example a click on "Transactions" in the menu.
  useEffect(() => {
    const address = withoutId(params)
    if (address === lastAddress.current) return
    lastAddress.current = address
    setView(fromAddress(params))
  }, [params])

  return { view, settledView, setView, linkedId: params.get("id") }
}

const UNDO_MS = 8000

export function TransactionsPageClient() {
  // "linkedId" is for example from a confirmed receipt.
  const { view, settledView, setView, linkedId } = useView()
  const { filters, page } = view

  const load = useCallback(
    () => api.listTransactions({ ...toQuery(settledView.filters), page: settledView.page }),
    [settledView]
  )
  const { data, error, refreshError, isLoading, reload } = useLoad(load)
  const paymentMethods = useLoad(api.listPaymentMethods)

  const [editing, setEditing] = useState<Transaction | "new" | null>(null)
  const setPage = (next: number) => setView({ filters, page: next })

  const isWrongOrder = filters.from !== "" && filters.to !== "" && filters.from > filters.to
  const isUpdating = isLoading || view !== settledView

  function finishEditing(message?: string) {
    setEditing(null)
    if (linkedId) setAddress(toAddress(view), null)
    if (message) {
      toast.success(message)
      reload()
      paymentMethods.reload()
    }
  }

  async function toggleExcluded({ id, merchant, isExcluded }: Transaction) {
    try {
      await api.updateTransaction(id, { isExcluded: !isExcluded })
      toast.success(isExcluded ? `${merchant} counts again` : `${merchant} is not in your totals any more`)
      reload()
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
  }

  async function remove({ id, merchant }: Transaction) {
    try {
      await api.deleteTransaction(id)
    } catch (failure) {
      toast.error(errorMessage(failure))
      return
    }
    toast.success(`${merchant} deleted`, {
      duration: UNDO_MS,
      action: { label: "Undo", onClick: () => restore(id, merchant) },
    })
    // The last one on this page is gone, so go back one page.
    if (data?.items.length === 1 && page > 1) setPage(page - 1)
    reload()
  }

  async function restore(id: string, merchant: string) {
    try {
      await api.restoreTransaction(id)
      toast.success(`${merchant} is back`)
      reload()
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
  }

  return (
    <>
      <div className="flex items-center justify-end gap-2">
        <ExportMenu
          query={toQuery(filters)}
          disabled={isWrongOrder || isUpdating || Boolean(error) || !data?.total}
        />
        <Button onClick={() => setEditing("new")}>
          <PlusIcon aria-hidden />
          Add transaction
        </Button>
      </div>

      {data && !error && !isWrongOrder ? (
        <StatCards
          stats={[
            { label: "Money in", value: formatMoney(data.totals.income), icon: ArrowDownLeftIcon, tone: "in" },
            { label: "Spending", value: formatMoney(data.totals.spending), icon: ArrowUpRightIcon, tone: "out" },
            { label: "Largest spending", value: formatMoney(data.totals.largestSpending), icon: TrendingUpIcon },
            { label: "Transactions", value: data.total.toLocaleString("id-ID"), icon: HashIcon },
          ]}
        />
      ) : (
        !error && !isWrongOrder && <StatsSkeleton />
      )}

      <TransactionFilters
        filters={filters}
        paymentMethods={paymentMethods.data ?? []}
        onChange={(next) => setView({ filters: next, page: 1 })}
      />

      <RefreshFailed error={refreshError} onRetry={reload} />
      {isWrongOrder ? (
        <EmptyState
          variant="filter"
          title="Please check the dates"
          description="The first date is later than the second date."
        />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data ? (
        <RowsSkeleton />
      ) : data.items.length === 0 ? (
        hasFilters(filters) ? (
          <EmptyState
            variant="filter"
            actionLabel="Clear filters"
            onAction={() => setView({ filters: NO_FILTERS, page: 1 })}
          />
        ) : (
          <EmptyState
            variant="transactions"
            actionLabel="Add transaction"
            onAction={() => setEditing("new")}
          />
        )
      ) : (
        <div
          aria-busy={isUpdating}
          className={cn("space-y-4 transition-opacity", isUpdating && "opacity-60")}
        >
          <TransactionTable
            transactions={data.items}
            days={data.days}
            onEdit={setEditing}
            onToggleExcluded={toggleExcluded}
            onDelete={remove}
          />
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}

      {editing && (
        <TransactionFormDialog
          transaction={editing === "new" ? undefined : editing}
          onClose={() => finishEditing()}
          onSaved={() => finishEditing(editing === "new" ? "Transaction added" : "Changes saved")}
        />
      )}
      {linkedId && !editing && (
        <LinkedTransaction
          key={linkedId}
          id={linkedId}
          onClose={() => finishEditing()}
          onSaved={() => finishEditing("Changes saved")}
        />
      )}
    </>
  )
}

// Opens the transaction from the address, /transactions?id=...
function LinkedTransaction({
  id,
  onClose,
  onSaved,
}: {
  id: string
  onClose: () => void
  onSaved: () => void
}) {
  const load = useCallback(() => api.getTransaction(id), [id])
  const { data, error } = useLoad(load)
  if (error) {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-muted p-3 text-sm">
        We could not open this transaction. {error}
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }
  return data ? <TransactionFormDialog transaction={data} onClose={onClose} onSaved={onSaved} /> : null
}
