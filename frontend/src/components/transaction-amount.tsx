import { cn } from "@/lib/utils"
import { formatMoney } from "@/lib/format"
import { isNeverCounted } from "@/lib/categories"
import type { Transaction } from "@/lib/types"

// "+" for money you received, "-" for spending, no sign for money that is not in the totals.
export function TransactionAmount({
  transaction: { amount, category, isExcluded },
}: {
  transaction: Pick<Transaction, "amount" | "category" | "isExcluded">
}) {
  const isLeftOut = isExcluded || isNeverCounted(category)
  const isIncome = category === "INCOME" && !isLeftOut
  return (
    <span
      className={cn(
        "text-sm font-semibold whitespace-nowrap tabular-nums",
        isIncome && "text-emerald-700 dark:text-emerald-400",
        isLeftOut && "text-muted-foreground"
      )}
    >
      {isIncome ? "+" : isLeftOut ? "" : "-"}
      {formatMoney(amount)}
    </span>
  )
}
