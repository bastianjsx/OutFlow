import { cn } from "@/lib/utils"
import { formatMoney } from "@/lib/format"
import type { Transaction } from "@/lib/types"

// "+" for money you received, "-" for spending, no sign for money you only moved.
export function TransactionAmount({
  transaction: { amount, category },
}: {
  transaction: Pick<Transaction, "amount" | "category">
}) {
  const isIncome = category === "INCOME"
  const isMoved = category === "TOP_UP" || category === "TRANSFER"
  return (
    <span
      className={cn(
        "text-sm font-semibold whitespace-nowrap tabular-nums",
        isIncome && "text-emerald-700 dark:text-emerald-400",
        isMoved && "text-muted-foreground"
      )}
    >
      {isIncome ? "+" : isMoved ? "" : "-"}
      {formatMoney(amount)}
    </span>
  )
}
