import { TriangleAlertIcon } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { getWarning } from "@/lib/receipts"
import type { Receipt, ReceiptStatus } from "@/lib/types"

const STATUS_LABELS: Record<ReceiptStatus, string> = {
  PENDING_REVIEW: "Needs review",
  CONFIRMED: "Confirmed",
  REJECTED: "Rejected",
  SKIPPED: "Skipped",
  FAILED: "Could not be read",
}

export function StatusBadge({ status }: { status: ReceiptStatus }) {
  return <Badge variant={status === "CONFIRMED" ? "default" : "outline"}>{STATUS_LABELS[status]}</Badge>
}

// Only receipts that still need a review show warnings.
export function WarningBadges({ receipt }: { receipt: Receipt }) {
  if (receipt.status !== "PENDING_REVIEW") return null
  const labels = [...new Set(receipt.flags.map((flag) => getWarning(flag).short))]
  return labels.map((label) => (
    <Badge
      key={label}
      variant="outline"
      className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
    >
      <TriangleAlertIcon aria-hidden />
      {label}
    </Badge>
  ))
}
