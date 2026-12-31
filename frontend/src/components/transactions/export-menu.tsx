"use client"

import { useState } from "react"
import { DownloadIcon, Loader2Icon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { api, errorMessage } from "@/lib/api"
import { downloadTransactions, type ExportFormat } from "@/lib/export"
import { today } from "@/lib/format"
import type { TransactionFilterQuery } from "@/lib/types"

// Saves every transaction that matches the filters, not only the page you see.
export function ExportMenu({
  query,
  disabled,
}: {
  query: TransactionFilterQuery
  disabled: boolean
}) {
  const [isBusy, setIsBusy] = useState(false)

  async function save(format: ExportFormat) {
    setIsBusy(true)
    try {
      const transactions = await api.exportTransactions(query)
      await downloadTransactions(transactions, format, `outflow-${today()}`)
      const count = transactions.length
      toast.success(`Exported ${count.toLocaleString("id-ID")} ${count === 1 ? "transaction" : "transactions"}`)
    } catch (failure) {
      toast.error(errorMessage(failure))
    }
    setIsBusy(false)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" disabled={disabled || isBusy} />}>
        {isBusy ? <Loader2Icon aria-hidden className="animate-spin" /> : <DownloadIcon aria-hidden />}
        Export
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuItem onClick={() => save("xlsx")}>Excel (.xlsx)</DropdownMenuItem>
        <DropdownMenuItem onClick={() => save("csv")}>CSV (.csv)</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
