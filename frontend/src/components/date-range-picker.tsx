"use client"

import { useEffect, useRef, useState } from "react"
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatDate, formatDateRange, formatLongDate, formatMonthOnly, today, toMonth } from "@/lib/format"
import { cn } from "@/lib/utils"

// Days are text such as "2026-12-31", like in the rest of the app, so they also compare in order.
type Range = { from: string; to: string } // "": no limit on that side

const FIRST_YEAR = 2000
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
const MONTHS = Array.from({ length: 12 }, (_, index) => {
  const value = String(index + 1).padStart(2, "0")
  return { value, label: formatMonthOnly(`2000-${value}`) }
})

function addDays(day: string, count: number) {
  return new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10)
}

function addMonths(month: string, count: number) {
  const [year, number] = month.split("-").map(Number)
  return toMonth(year, number + count)
}

// Six weeks from Monday, so the calendar keeps the same height in every month.
function listDays(month: string) {
  const first = `${month}-01`
  const daysAfterMonday = (new Date(first).getUTCDay() + 6) % 7
  return Array.from({ length: 42 }, (_, index) => addDays(first, index - daysAfterMonday))
}

const inOrder = (one: string, other: string): Range =>
  one <= other ? { from: one, to: other } : { from: other, to: one }

function describe({ from, to }: Range) {
  if (from && to) return from <= to ? formatDateRange(from, to) : "Check the dates"
  if (from) return `From ${formatDate(from)}`
  return to ? `Until ${formatDate(to)}` : "Any date"
}

export function DateRangePicker({ from, to, onChange }: Range & { onChange: (range: Range) => void }) {
  const [isOpen, setIsOpen] = useState(false)
  const text = describe({ from, to })

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger render={<Button variant="outline" />} aria-label={`Dates: ${text}`}>
        <CalendarIcon aria-hidden className="text-muted-foreground" />
        <span className="tabular-nums">{text}</span>
      </PopoverTrigger>
      <PopoverContent aria-label="Choose dates">
        {/* Starts fresh each time it opens. */}
        <RangeCalendar
          from={from}
          to={to}
          onChange={(range) => {
            onChange(range)
            setIsOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

function RangeCalendar({ from, to, onChange }: Range & { onChange: (range: Range) => void }) {
  const now = today()
  const [month, setMonth] = useState((to || from || now).slice(0, 7))
  const [start, setStart] = useState<string | null>(null) // the first of the two clicks
  const [hovered, setHovered] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null) // moved there with the keyboard
  const grid = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focused) grid.current?.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus()
  }, [focused])

  const days = listDays(month)
  const shown = start ? inOrder(start, hovered ?? start) : { from, to }
  const isInRange = (day: string) =>
    Boolean(shown.from || shown.to) &&
    (!shown.from || day >= shown.from) &&
    (!shown.to || day <= shown.to)
  // Tab goes to one day only. The arrow keys go to the others.
  const tabDay =
    [focused, shown.to, now].find((day) => day && day.startsWith(month)) ?? `${month}-01`

  const [year, monthNumber] = month.split("-")
  const lastYear = Math.max(Number(now.slice(0, 4)) + 1, Number(year))
  const firstYear = Math.min(FIRST_YEAR, Number(year))
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => String(lastYear - index))

  function choose(day: string) {
    if (start) return onChange(inOrder(start, day))
    setStart(day)
    setHovered(null)
    setMonth(day.slice(0, 7))
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    const day = event.currentTarget.dataset.day ?? now
    const steps: Record<string, string> = {
      ArrowLeft: addDays(day, -1),
      ArrowRight: addDays(day, 1),
      ArrowUp: addDays(day, -7),
      ArrowDown: addDays(day, 7),
      PageUp: `${addMonths(month, -1)}-01`,
      PageDown: `${addMonths(month, 1)}-01`,
    }
    const next = steps[event.key]
    if (!next) return
    event.preventDefault()
    if (next < `${firstYear}-01-01` || next > `${lastYear}-12-31`) return
    setMonth(next.slice(0, 7))
    setFocused(next)
    setHovered(next)
  }

  return (
    <div className="w-63 space-y-3">
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous month"
          disabled={month <= `${firstYear}-01`}
          onClick={() => setMonth(addMonths(month, -1))}
        >
          <ChevronLeftIcon aria-hidden />
        </Button>
        <div className="flex flex-1 justify-center gap-1">
          <HeaderSelect
            label="Month"
            items={MONTHS}
            value={monthNumber}
            onChange={(value) => setMonth(`${year}-${value}`)}
          />
          <HeaderSelect
            label="Year"
            items={years.map((value) => ({ value, label: value }))}
            value={year}
            onChange={(value) => setMonth(`${value}-${monthNumber}`)}
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next month"
          disabled={month >= `${lastYear}-12`}
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRightIcon aria-hidden />
        </Button>
      </div>

      <div>
        <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-xs text-muted-foreground">
          {WEEKDAYS.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div
          ref={grid}
          role="group"
          aria-label={`${formatMonthOnly(month)} ${year}`}
          className="grid grid-cols-7 gap-y-1"
          onMouseLeave={() => setHovered(null)}
        >
          {days.map((day, index) => {
            const isEnd = day === shown.from || day === shown.to
            return (
              <div
                key={day}
                className={cn(
                  isInRange(day) && "bg-muted",
                  (day === shown.from || index % 7 === 0) && "rounded-l-lg",
                  (day === shown.to || index % 7 === 6) && "rounded-r-lg"
                )}
              >
                <button
                  type="button"
                  data-day={day}
                  tabIndex={day === tabDay ? 0 : -1}
                  aria-label={formatLongDate(day)}
                  aria-pressed={isInRange(day)}
                  aria-current={day === now ? "date" : undefined}
                  onClick={() => choose(day)}
                  onMouseEnter={() => setHovered(day)}
                  onKeyDown={onKeyDown}
                  className={cn(
                    "relative flex size-9 items-center justify-center rounded-lg text-sm tabular-nums transition-colors outline-none hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50",
                    !day.startsWith(month) && "text-muted-foreground/60",
                    day === now &&
                      "font-semibold after:absolute after:bottom-1 after:size-1 after:rounded-full after:bg-current",
                    isEnd && "bg-primary font-medium text-primary-foreground hover:bg-primary/90"
                  )}
                >
                  {Number(day.slice(8))}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      <div className="flex h-7 items-center justify-between gap-2 text-xs text-muted-foreground">
        <span aria-live="polite">{start ? "Now choose the last day" : "Choose the first day"}</span>
        {start ? (
          <Button variant="ghost" size="sm" onClick={() => onChange({ from: start, to: "" })}>
            No end date
          </Button>
        ) : (
          (from || to) && (
            <Button variant="ghost" size="sm" onClick={() => onChange({ from: "", to: "" })}>
              Any date
            </Button>
          )
        )}
      </div>
    </div>
  )
}

function HeaderSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="border-transparent font-medium hover:bg-muted dark:bg-transparent"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        alignItemWithTrigger={false}
        className="max-h-[min(15rem,var(--available-height))] min-w-28"
      >
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
