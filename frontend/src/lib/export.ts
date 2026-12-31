import type { Row } from "write-excel-file/browser"
import { CATEGORIES, isNeverCounted } from "@/lib/categories"
import type { Transaction } from "@/lib/types"

export type ExportFormat = "xlsx" | "csv"

const COLUMNS: { name: string; width: number; value: (item: Transaction) => string | number }[] = [
  { name: "Date", width: 12, value: (item) => item.date },
  { name: "Merchant", width: 32, value: (item) => item.merchant },
  { name: "Description", width: 40, value: (item) => item.description ?? "" },
  { name: "Category", width: 18, value: (item) => CATEGORIES[item.category].label },
  { name: "Paid with", width: 16, value: (item) => item.paymentMethod ?? "" },
  { name: "Type", width: 13, value: getType },
  { name: "Amount (Rp)", width: 15, value: (item) => item.amount },
  { name: "Added by", width: 10, value: (item) => (item.source === "EMAIL" ? "Email" : "Manual") },
]

// Amounts are always positive, so this says what they mean for the totals.
function getType({ category, isExcluded }: Transaction) {
  if (isExcluded || isNeverCounted(category)) return "Not counted"
  return category === "INCOME" ? "Income" : "Spending"
}

export async function downloadTransactions(
  transactions: Transaction[],
  format: ExportFormat,
  name: string
) {
  const file = format === "csv" ? toCsv(transactions) : await toExcel(transactions)
  const url = URL.createObjectURL(file)
  const link = document.createElement("a")
  link.href = url
  link.download = `${name}.${format}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000) // after the browser has started to save it
}

export function toCsv(transactions: Transaction[]) {
  const rows = [
    COLUMNS.map((column) => column.name),
    ...transactions.map((item) => COLUMNS.map((column) => column.value(item))),
  ]
  const text = rows.map((row) => row.map(toCsvCell).join(",")).join("\r\n")
  // The invisible character at the start tells Excel that this is UTF-8.
  return new Blob([`\uFEFF${text}\r\n`], { type: "text/csv;charset=utf-8" })
}

function toCsvCell(value: string | number) {
  if (typeof value === "number") return String(value)
  // Spreadsheets run text that starts like this as a formula, and shop names come from emails.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

async function toExcel(transactions: Transaction[]) {
  // Only loaded when somebody exports.
  const { default: writeExcelFile } = await import("write-excel-file/browser")
  const rows: Row[] = [
    COLUMNS.map((column) => ({ value: column.name, fontWeight: "bold" })),
    ...transactions.map((item) =>
      COLUMNS.map((column) => {
        if (column.name === "Date") {
          return { value: new Date(item.date), type: Date, format: "yyyy-mm-dd" }
        }
        const value = column.value(item)
        return typeof value === "number"
          ? { value, type: Number, format: "#,##0" }
          : { value, type: String }
      })
    ),
  ]
  return writeExcelFile(rows, {
    sheet: "Transactions",
    columns: COLUMNS.map(({ width }) => ({ width })),
    stickyRowsCount: 1,
  }).toBlob()
}
