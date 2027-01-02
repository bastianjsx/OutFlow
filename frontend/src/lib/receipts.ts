// Words for the codes that the backend sends with receipts.

import type { Receipt } from "@/lib/types"

export type ReceiptField = "merchant" | "amount" | "currency" | "date" | "category" | "receipt"

// "short" is for lists. "message" is shown next to the field.
const WARNINGS: Record<string, { field: ReceiptField; short: string; message: string }> = {
  MISSING_AMOUNT: {
    field: "amount",
    short: "No total",
    message: "We could not find the total. Please enter it.",
  },
  AMBIGUOUS_TOTAL: {
    field: "amount",
    short: "Check total",
    message: "We found more than one total. Please enter the right one.",
  },
  DETAILS_IN_ATTACHMENT: {
    field: "amount",
    short: "See attachment",
    message: "The details may be in an attachment. Please open the original email.",
  },
  MISSING_CURRENCY: {
    field: "currency",
    short: "No currency",
    message: "We could not find the currency. Please choose one.",
  },
  AMBIGUOUS_CURRENCY: {
    field: "currency",
    short: "Check currency",
    message: "This symbol is used by several currencies. Please choose one.",
  },
  AMBIGUOUS_DATE: {
    field: "date",
    short: "Check date",
    message: "This date can be read in two ways. Please check it.",
  },
  DATE_FROM_EMAIL: {
    field: "date",
    short: "Check date",
    message: "We found no date, so we used the day the email arrived.",
  },
  MERCHANT_FROM_SENDER: {
    field: "merchant",
    short: "Check shop",
    message: "We found no shop name, so we used the sender.",
  },
  UNCERTAIN_CATEGORY: {
    field: "category",
    short: "Check category",
    message: "We are not sure about this category.",
  },
  POSSIBLE_DUPLICATE: {
    field: "receipt",
    short: "Possible duplicate",
    message: "This may already be saved. Compare it before you confirm.",
  },
}

const UNKNOWN_WARNING = {
  field: "receipt" as const,
  short: "Check receipt",
  message: "Please check this receipt.",
}

export function getWarning(flag: string) {
  return Object.hasOwn(WARNINGS, flag) ? WARNINGS[flag] : UNKNOWN_WARNING
}

export function getWarnings(flags: string[], field: ReceiptField) {
  const messages = flags.map(getWarning).filter((warning) => warning.field === field)
  return [...new Set(messages.map((warning) => warning.message))]
}

// The backend refuses to confirm a receipt without these.
export function hasAllDetails({ amount, currency, amountIdr }: Receipt) {
  return amount !== null && currency !== null && (currency === "IDR" || amountIdr !== null)
}

const SKIP_REASONS: Record<string, string> = {
  REFUND: "This is a refund.",
  CANCELLED: "The order was cancelled.",
  PAYMENT_FAILED: "The payment failed.",
  PAYMENT_PENDING: "The payment was not finished yet.",
  SHIPPING_UPDATE: "This is a shipping update.",
  PROMOTION: "This is an advertisement.",
  ALREADY_IMPORTED: "Everything in this statement was already imported.",
  NO_EXPENSES: "This statement has no expenses.",
  NOT_AN_EXPENSE: "This is a top-up or cashback, not an expense.",
  NO_TOTAL: "We found no total in this email.",
}

export function getSkipReason(reason: string | null) {
  return (reason && SKIP_REASONS[reason]) || "This email is not a completed purchase."
}
