// The shapes that the Outflow backend sends. Keep these the same as the backend.

export type SpendingCategory =
  | "FOOD_BEVERAGE"
  | "GROCERIES"
  | "TRANSPORTATION"
  | "SHOPPING"
  | "ENTERTAINMENT"
  | "LIFESTYLE"
  | "BILLS_UTILITIES"
  | "HEALTHCARE"
  | "EDUCATION"
  | "TRAVEL"
  | "OTHER"

export type Category = SpendingCategory | "INCOME" | "TOP_UP" | "TRANSFER" | "STEAM"

export type User = {
  id: string
  email: string
  name: string
  picture: string | null
  createdAt: string
}

export type Transaction = {
  id: string
  merchant: string
  description: string | null
  amount: number // always whole rupiah
  date: string // "YYYY-MM-DD"
  category: Category
  source: "MANUAL" | "EMAIL"
  isExcluded: boolean // the user does not want it in the totals
  paymentMethod: string | null // where the money came from, such as "OVO"
}

export type TransactionInput = {
  merchant: string
  description: string | null
  amount: number
  date: string
  category: Category
  isExcluded?: boolean
  paymentMethod?: string | null
}

export type Page<T> = {
  items: T[]
  page: number
  pageSize: number
  total: number
}

export type TransactionFilterQuery = {
  search?: string
  category?: Category
  paymentMethod?: string
  withoutPaymentMethod?: "true"
  from?: string
  to?: string
  sortBy?: "date" | "amount"
  order?: "asc" | "desc"
}

export type TransactionQuery = TransactionFilterQuery & { page?: number; pageSize?: number }

// "totals" covers every matching transaction, not only this page.
export type TransactionPage = Page<Transaction> & {
  days: { date: string; spending: number }[] // each day on this page; empty when sorted by amount
  totals: { spending: number; income: number; largestSpending: number }
}

export type CategoryTotal = { category: SpendingCategory; total: number }

// "This month" is the month you ask for. Without one it is the current month.
export type Summary = {
  thisMonth: number
  lastMonth: number
  lastMonthSoFar: number // up to the same day as today
  incomeThisMonth: number
  byCategory: CategoryTotal[]
  byCategoryLastMonth: CategoryTotal[]
  byPaymentMethod: { paymentMethod: string | null; total: number }[] // this month, largest first
  monthly: { month: string; total: number }[] // oldest first, "2026-12"
  firstMonth: string | null // of the oldest transaction
  recent: Transaction[]
}

export type GmailConnection = {
  status: "NOT_CONNECTED" | "CONNECTED" | "NEEDS_RECONNECT"
  email: string | null
  connectedAt: string | null
  lastSyncedAt: string | null
}

export type GmailSync = {
  id: string
  status: "RUNNING" | "COMPLETED" | "FAILED"
  startedAt: string
  finishedAt: string | null
  foundCount: number
  importedCount: number
  skippedCount: number
  failedCount: number
  errorCode: string | null
}

export type ReceiptStatus =
  | "PENDING_REVIEW"
  | "CONFIRMED"
  | "REJECTED"
  | "SKIPPED"
  | "FAILED"

export type ReceiptItem = { name: string; quantity: number; price: number | null }

export type Receipt = {
  id: string
  gmailAddress: string
  sender: string
  subject: string
  receivedAt: string
  merchant: string | null
  description: string | null
  amount: number | null // in "currency"
  currency: string | null
  amountIdr: number | null // only for receipts in another currency
  date: string | null // "YYYY-MM-DD"
  category: Category | null
  foundCategory: Category | null // before any correction
  transactionRef: string | null
  paymentMethod: string | null
  items: ReceiptItem[] | null
  flags: string[]
  status: ReceiptStatus
  skipReason: string | null
  transactionId: string | null
  duplicateReceiptId: string | null
  duplicateTransactionId: string | null
}

export type ReceiptChanges = {
  merchant?: string
  description?: string | null
  amount?: number
  currency?: string
  amountIdr?: number | null
  date?: string
  category?: Category
}
