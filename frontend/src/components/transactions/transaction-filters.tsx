"use client"

import { SearchIcon } from "lucide-react"
import { CategoryDot } from "@/components/category"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CATEGORY_OPTIONS } from "@/lib/categories"
import type { Category } from "@/lib/types"

export type Filters = {
  search: string
  category: Category | "all"
  from: string
  to: string
  sort: "date-desc" | "date-asc" | "amount-desc" | "amount-asc"
}

export const NO_FILTERS: Filters = { search: "", category: "all", from: "", to: "", sort: "date-desc" }

const SORT_OPTIONS: { value: Filters["sort"]; label: string }[] = [
  { value: "date-desc", label: "Newest first" },
  { value: "date-asc", label: "Oldest first" },
  { value: "amount-desc", label: "Highest amount" },
  { value: "amount-asc", label: "Lowest amount" },
]

export function hasFilters({ search, category, from, to }: Filters) {
  return search.trim() !== "" || category !== "all" || from !== "" || to !== ""
}

export function TransactionFilters({
  filters,
  onChange,
}: {
  filters: Filters
  onChange: (filters: Filters) => void
}) {
  const set = (changes: Partial<Filters>) => onChange({ ...filters, ...changes })

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full lg:min-w-[200px] lg:w-auto lg:flex-1">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search transactions"
          placeholder="Search shop, description or OVO, BCA…"
          maxLength={200}
          value={filters.search}
          onChange={(event) => set({ search: event.target.value })}
          className="pl-8"
        />
      </div>

      <Select
        items={[{ value: "all", label: "All categories" }, ...CATEGORY_OPTIONS]}
        value={filters.category}
        onValueChange={(category) => category && set({ category })}
      >
        <SelectTrigger aria-label="Category">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="max-h-[min(15rem,var(--available-height))]">
          <SelectItem value="all">All categories</SelectItem>
          {CATEGORY_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              <CategoryDot category={option.value} />
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={SORT_OPTIONS}
        value={filters.sort}
        onValueChange={(sort) => sort && set({ sort })}
      >
        <SelectTrigger aria-label="Order">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORT_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="grid w-full grid-cols-2 gap-2 text-sm text-muted-foreground sm:flex sm:w-auto">
        <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-1.5">
          From
          <Input
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => set({ from: event.target.value })}
            className="text-foreground sm:w-[8.5rem]"
          />
        </label>
        <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-1.5">
          To
          <Input
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => set({ to: event.target.value })}
            className="text-foreground sm:w-[8.5rem]"
          />
        </label>
      </div>

      {hasFilters(filters) && (
        <Button variant="ghost" onClick={() => onChange({ ...NO_FILTERS, sort: filters.sort })}>
          Clear
        </Button>
      )}
    </div>
  )
}
