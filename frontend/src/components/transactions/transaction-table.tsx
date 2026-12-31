"use client"

import { EyeIcon, EyeOffIcon, MoreHorizontalIcon, PencilIcon, Trash2Icon } from "lucide-react"
import { CategoryBadge } from "@/components/category"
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
import { isNeverCounted } from "@/lib/categories"
import { formatDate } from "@/lib/format"
import type { Transaction } from "@/lib/types"

export function TransactionTable({
  transactions,
  onEdit,
  onToggleExcluded,
  onDelete,
}: {
  transactions: Transaction[]
  onEdit: (transaction: Transaction) => void
  onToggleExcluded: (transaction: Transaction) => void
  onDelete: (transaction: Transaction) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="pl-3">Merchant</TableHead>
            <TableHead className="hidden w-44 xl:table-cell">Category</TableHead>
            <TableHead className="hidden w-32 xl:table-cell">Paid with</TableHead>
            <TableHead className="hidden w-32 lg:table-cell">Date</TableHead>
            <TableHead className="hidden w-24 lg:table-cell">Added by</TableHead>
            <TableHead className="w-32 text-right sm:w-36">Amount</TableHead>
            <TableHead className="w-11">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {transactions.map((transaction) => {
            const sourceBadge = (
              <Badge variant="outline">{transaction.source === "EMAIL" ? "Email" : "Manual"}</Badge>
            )
            return (
              <TableRow key={transaction.id}>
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
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground xl:hidden">
                        <CategoryBadge category={transaction.category} />
                        {transaction.paymentMethod && (
                          <Badge variant="outline" className="max-w-full" title={transaction.paymentMethod}>
                            <span className="truncate">{transaction.paymentMethod}</span>
                          </Badge>
                        )}
                        <span className="flex flex-wrap items-center gap-1.5 lg:hidden">
                          {sourceBadge}
                          {formatDate(transaction.date)}
                        </span>
                      </div>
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
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDate(transaction.date)}
                </TableCell>
                <TableCell className="hidden lg:table-cell">{sourceBadge}</TableCell>
                <TableCell className="text-right">
                  <TransactionAmount transaction={transaction} />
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
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
