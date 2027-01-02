import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { formatMonth, toMonth } from "@/lib/format"

const MAX_MONTHS = 120 // one old date by mistake must not give an endless list

// Every month from "first" to "last", newest first.
function listMonths(first: string, last: string) {
  const [year, number] = last.split("-").map(Number)
  const months = [last]
  while (months[months.length - 1] > first && months.length < MAX_MONTHS) {
    months.push(toMonth(year, number - months.length))
  }
  return months
}

export function MonthPicker({
  month,
  first,
  last,
  onChange,
}: {
  month: string
  first: string
  last: string
  onChange: (month: string) => void
}) {
  const months = listMonths(first < month ? first : month, last)
  const position = months.indexOf(month)
  // A month that is too old for the list, typed in the address.
  const items = (position < 0 ? [...months, month] : months).map((value) => ({
    value,
    label: formatMonth(value),
  }))
  const index = position < 0 ? items.length - 1 : position

  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous month"
        disabled={index >= items.length - 1}
        onClick={() => onChange(items[index + 1].value)}
      >
        <ChevronLeftIcon aria-hidden />
      </Button>
      <Select items={items} value={month} onValueChange={(value) => value && onChange(value)}>
        <SelectTrigger aria-label="Month" className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="icon"
        aria-label="Next month"
        disabled={index === 0}
        onClick={() => onChange(items[index - 1].value)}
      >
        <ChevronRightIcon aria-hidden />
      </Button>
    </div>
  )
}
