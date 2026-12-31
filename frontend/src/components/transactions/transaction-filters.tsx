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
import { getDatePresets, hasFilters, NO_FILTERS, SORT_OPTIONS, type Filters } from "@/lib/filters"

export function TransactionFilters({
  filters,
  paymentMethods,
  onChange,
}: {
  filters: Filters
  paymentMethods: string[]
  onChange: (filters: Filters) => void
}) {
  const set = (changes: Partial<Filters>) => onChange({ ...filters, ...changes })
  const { paidWith } = filters
  // The chosen one is always in the list, also while the list loads.
  const names =
    paidWith && !paymentMethods.includes(paidWith) ? [paidWith, ...paymentMethods] : paymentMethods
  const paidWithOptions = [
    { value: null, label: "All sources" },
    ...names.map((name) => ({ value: name, label: name })),
    { value: "", label: "Not filled in" },
  ]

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
          placeholder="Search shop or description…"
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
        items={paidWithOptions}
        value={paidWith}
        onValueChange={(value) => set({ paidWith: value })}
      >
        <SelectTrigger aria-label="Paid with" className="max-w-44 data-placeholder:text-foreground">
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} className="max-h-[min(15rem,var(--available-height))]">
          {paidWithOptions.map((option) => (
            <SelectItem key={option.label} value={option.value}>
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

      {/* Starts a new line. */}
      <div className="hidden basis-full lg:block" />
      <div role="group" aria-label="Dates" className="flex gap-1.5">
        {getDatePresets().map(({ label, from, to }) => {
          const isOn = filters.from === from && filters.to === to
          return (
            <Button
              key={label}
              variant={isOn ? "secondary" : "outline"}
              aria-pressed={isOn}
              onClick={() => set(isOn ? { from: "", to: "" } : { from, to })}
            >
              {label}
            </Button>
          )
        })}
      </div>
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
