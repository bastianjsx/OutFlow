import { CATEGORIES } from "@/lib/categories"
import { today } from "@/lib/format"
import type { Category } from "@/lib/types"

// The filters of the Transactions page, and how they look in its address.

export type Filters = {
  search: string
  category: Category | "all"
  paidWith: string | null // null: all, "": not filled in
  from: string
  to: string
  sort: "date-desc" | "date-asc" | "amount-desc" | "amount-asc"
}

export type View = { filters: Filters; page: number }

export const NO_FILTERS: Filters = {
  search: "",
  category: "all",
  paidWith: null,
  from: "",
  to: "",
  sort: "date-desc",
}

export const SORT_OPTIONS: { value: Filters["sort"]; label: string }[] = [
  { value: "date-desc", label: "Newest first" },
  { value: "date-asc", label: "Oldest first" },
  { value: "amount-desc", label: "Highest amount" },
  { value: "amount-asc", label: "Lowest amount" },
]

export function hasFilters({ search, category, paidWith, from, to }: Filters) {
  return search.trim() !== "" || category !== "all" || paidWith !== null || from !== "" || to !== ""
}

// Only what is different from normal, so the address stays short.
export function toAddress({ filters, page }: View) {
  const params = new URLSearchParams()
  if (filters.search.trim()) params.set("search", filters.search.trim())
  if (filters.category !== "all") params.set("category", filters.category)
  if (filters.paidWith !== null) params.set("paidWith", filters.paidWith)
  if (filters.from) params.set("from", filters.from)
  if (filters.to) params.set("to", filters.to)
  if (filters.sort !== NO_FILTERS.sort) params.set("sort", filters.sort)
  if (page > 1) params.set("page", String(page))
  return params.toString()
}

// Anybody can type an address, so ignore values that do not exist.
export function fromAddress(params: { get: (name: string) => string | null }): View {
  const day = (name: string) => {
    const value = params.get(name) ?? ""
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : ""
  }
  const category = params.get("category") ?? ""
  const page = Number(params.get("page"))
  return {
    filters: {
      search: (params.get("search") ?? "").slice(0, 200),
      category: Object.hasOwn(CATEGORIES, category) ? (category as Category) : "all",
      paidWith: params.get("paidWith")?.slice(0, 100) ?? null,
      from: day("from"),
      to: day("to"),
      sort: SORT_OPTIONS.find(({ value }) => value === params.get("sort"))?.value ?? NO_FILTERS.sort,
    },
    page: Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1,
  }
}

// The first and last day of a month, "2026-12". "offset" -1 is the month before it.
export function monthRange(month: string, offset = 0) {
  const [year, number] = month.split("-").map(Number)
  const toDay = (date: number) => new Date(date).toISOString().slice(0, 10)
  return {
    from: toDay(Date.UTC(year, number - 1 + offset, 1)),
    to: toDay(Date.UTC(year, number + offset, 0)),
  }
}

export function getDatePresets() {
  const now = today()
  const thirtyDays = new Date(Date.parse(now) - 29 * 86_400_000).toISOString().slice(0, 10)
  return [
    { label: "This month", ...monthRange(now.slice(0, 7)) },
    { label: "Last month", ...monthRange(now.slice(0, 7), -1) },
    { label: "Last 30 days", from: thirtyDays, to: now },
  ]
}

// Opens the Transactions page with only the transactions behind a number in a chart.
export function transactionsLink(month: string, filters: Partial<Filters>) {
  return `/transactions?${toAddress({ filters: { ...NO_FILTERS, ...monthRange(month), ...filters }, page: 1 })}`
}
