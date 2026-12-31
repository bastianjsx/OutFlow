"use client"

import { useCallback, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowDownLeftIcon, ArrowUpRightIcon, HashIcon, PlusIcon, TrendingUpIcon } from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState } from "@/components/empty-state"
import { ErrorState } from "@/components/error-state"
import { Pager } from "@/components/pager"
import { RowsSkeleton, StatsSkeleton } from "@/components/skeletons"
import { StatCards } from "@/components/stat-cards"
import {
  hasFilters,
  NO_FILTERS,
  TransactionFilters,
  type Filters,
} from "@/components/transactions/transaction-filters"
import { TransactionFormDialog } from "@/components/transactions/transaction-form-dialog"
import { TransactionTable } from "@/components/transactions/transaction-table"
import { Button } from "@/components/ui/button"
import { useDebounced } from "@/hooks/use-debounced"
import { useLoad } from "@/hooks/use-load"
import { api, errorMessage } from "@/lib/api"
import { formatMoney } from "@/lib/format"
import type { Transaction, TransactionQuery } from "@/lib/types"
import { cn } from "@/lib/utils"

type View = { filters: Filters; page: number }

function toQuery({ filters, page }: View): TransactionQuery {
  const [sortBy, order] = filters.sort.split("-") as ["date" | "amount", "asc" | "desc"]
  // While you type a year, the input gives dates such as 0002-01-01. Ignore those.
  const day = (value: string) => (value >= "1900-01-01" ? value : undefined)
  return {
    search: filters.search.trim(),
    category: filters.category === "all" ? undefined : filters.category,
    from: day(filters.from),
    to: day(filters.to),
    sortBy,
    order,
    page,
  }
}

export function TransactionsPageClient() {
  const router = useRouter()
  const linkedId = useSearchParams().get("id") // for example from a confirmed receipt
  const [view, setView] = useState<View>({ filters: NO_FILTERS, page: 1 })
  const { filters, page } = view

  const settledView = useDebounced(view)
  const load = useCallback(() => api.listTransactions(toQuery(settledView)), [settledView])
  const { data, error, isLoading, reload } = useLoad(load)

  const [editing, setEditing] = useState<Transaction | "new" | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const setPage = (next: number) => setView({ filters, page: next })

  const isWrongOrder = filters.from !== "" && filters.to !== "" && filters.from > filters.to
  const isUpdating = isLoading || view !== settledView

  function finishEditing(message?: string) {
    setEditing(null)
    if (linkedId) router.replace("/transactions")
    if (message) {
      toast.success(message)
      reload()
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

  async function deleteSelected() {
    if (!deleting) return
    await api.deleteTransaction(deleting.id)
    toast.success("Transaction deleted")
    // The last one on this page is gone, so go back one page.
    if (data?.items.length === 1 && page > 1) setPage(page - 1)
    reload()
  }

  return (
    <>
      <div className="flex items-center justify-end">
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
        onChange={(next) => setView({ filters: next, page: 1 })}
      />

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
            onEdit={setEditing}
            onToggleExcluded={toggleExcluded}
            onDelete={setDeleting}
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
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this transaction?"
        description={
          deleting
            ? `${deleting.merchant}, ${formatMoney(deleting.amount)}. You cannot undo this.`
            : ""
        }
        confirmLabel="Delete"
        isDestructive
        onConfirm={deleteSelected}
      />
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
