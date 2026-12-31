"use client"

import { Fragment } from "react"
import { EyeIcon, EyeOffIcon, MailIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { CategoryBadge, CategoryDot } from "@/components/category"
import { MerchantAvatar } from "@/components/merchant-avatar"
import { TransactionAmount } from "@/components/transaction-amount"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { CATEGORIES, isNeverCounted } from "@/lib/categories"
import { formatDate, formatDayHeading, formatMoney } from "@/lib/format"
import type { Transaction, TransactionPage } from "@/lib/types"

export function TransactionTable({
  transactions,
  days,
  onEdit,
  onToggleExcluded,
  onDelete,
}: {
  transactions: Transaction[]
  days: TransactionPage["days"] // with days, the table has a heading for each one
  onEdit: (transaction: Transaction) => void
  onToggleExcluded: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}) {
  const isGrouped = days.length > 0
  const spending = new Map(days.map((day) => [day.date, day.spending]))

  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-3">Merchant</TableHead>
            <TableHead className="hidden w-44 xl:table-cell">Category</TableHead>
            <TableHead className="hidden w-32 xl:table-cell">Paid with</TableHead>
            {!isGrouped && <TableHead className="hidden w-32 lg:table-cell">Date</TableHead>}
            <TableHead className="hidden w-24 lg:table-cell">Added by</TableHead>
            <TableHead className="w-32 text-right sm:w-36">Amount</TableHead>
            <TableHead className="w-11">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transactions.map((transaction, index) => {
            const { date } = transaction
            const isNewDay = isGrouped && transactions[index - 1]?.date !== date
            return (
              <Fragment key={transaction.id}>
                {isNewDay && <DayHeading date={date} spending={spending.get(date) ?? 0} />}
                <TableRow>
                  <TableCell className="pl-3">
                    <div className="flex items-center gap-2.5">
                      <MerchantAvatar merchant={transaction.merchant} />
                      <div className="min-w-0 flex-1">
                        <p
                          className="line-clamp-2 text-sm font-medium break-words whitespace-normal"
                          title={transaction.merchant}
                        >
                          {transaction.merchant}
                        </p>
                        {transaction.isExcluded && (
                          <Badge variant="outline" className="text-muted-foreground">
                            Not counted
                          </Badge>
                        )}
                        {transaction.description && (
                          <p
                            className="truncate text-xs text-muted-foreground"
                            title={transaction.description}
                          >
                            {transaction.description}
                          </p>
                        )}
                        {/* What the hidden columns show on larger screens. */}
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground xl:hidden">
                          <CategoryDot category={transaction.category} />
                          <span className="truncate">{CATEGORIES[transaction.category].label}</span>
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden xl:table-cell">
                    <CategoryBadge category={transaction.category} />
                  </TableCell>
                  <TableCell
                    className="hidden truncate xl:table-cell"
                    title={transaction.paymentMethod ?? undefined}
                  >
                    {transaction.paymentMethod ?? <span className="text-muted-foreground">-</span>}
                  </TableCell>
                  {!isGrouped && (
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {formatDate(date)}
                    </TableCell>
                  )}
                  <TableCell className="hidden lg:table-cell">
                    <Badge variant="outline">{transaction.source === "EMAIL" ? "Email" : "Manual"}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <TransactionAmount transaction={transaction} />
                    <p className="flex items-center justify-end gap-1 text-xs text-muted-foreground xl:hidden">
                      {transaction.source === "EMAIL" && (
                        <MailIcon aria-label="From an email" className="size-3 shrink-0 lg:hidden" />
                      )}
                      <span className="truncate" title={transaction.paymentMethod ?? undefined}>
                        {transaction.paymentMethod}
                      </span>
                    </p>
                    {!isGrouped && (
                      <p className="text-xs text-muted-foreground lg:hidden">{formatDate(date)}</p>
                    )}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
                        <MoreHorizontalIcon aria-hidden />
                        <span className="sr-only">Actions for {transaction.merchant}</span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-auto">
                        <DropdownMenuItem onClick={() => onEdit(transaction)}>
                          <PencilIcon aria-hidden />
                          Edit
                        </DropdownMenuItem>
                        {!isNeverCounted(transaction.category) && (
                          <DropdownMenuItem onClick={() => onToggleExcluded(transaction)}>
                            {transaction.isExcluded ? <EyeIcon aria-hidden /> : <EyeOffIcon aria-hidden />}
                            {transaction.isExcluded ? "Count again" : "Don't count"}
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem variant="destructive" onClick={() => onDelete(transaction)}>
                          <Trash2Icon aria-hidden />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              </Fragment>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

// Has the same cells as a normal row, so the total stands above the amounts.
function DayHeading({ date, spending }: { date: string; spending: number }) {
  return (
    <TableRow className="bg-muted/40 text-xs hover:bg-muted/40">
      <TableHead scope="row" className="h-8 pl-3 text-xs">
        {formatDayHeading(date)}
      </TableHead>
      <TableCell className="hidden xl:table-cell" />
      <TableCell className="hidden xl:table-cell" />
      <TableCell className="hidden lg:table-cell" />
      <TableCell className="py-0 text-right text-muted-foreground tabular-nums">
        {spending > 0 && (
          <>
            <span className="sr-only">Spent </span>
            {formatMoney(spending)}
          </>
        )}
      </TableCell>
      <TableCell />
    </TableRow>
  )
}
