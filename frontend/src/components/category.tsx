import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CATEGORIES, CATEGORY_OPTIONS } from "@/lib/categories"
import type { Category } from "@/lib/types"

export function CategoryDot({ category }: { category: Category }) {
  return (
    <span
      aria-hidden
      className="size-2 shrink-0 rounded-full"
      style={{ backgroundColor: CATEGORIES[category].color }}
    />
  )
}

export function CategoryBadge({ category }: { category: Category }) {
  return (
    <Badge variant="secondary">
      <CategoryDot category={category} />
      {CATEGORIES[category].label}
    </Badge>
  )
}

export function CategorySelect({
  value,
  onChange,
  disabled,
  ...props
}: {
  value: Category | null
  onChange: (category: Category) => void
  disabled?: boolean
  id: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}) {
  return (
    <Select
      items={CATEGORY_OPTIONS}
      value={value}
      onValueChange={(next) => next && onChange(next)}
      disabled={disabled}
    >
      <SelectTrigger {...props} className="w-full">
        <SelectValue placeholder="Choose a category" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-[min(15rem,var(--available-height))]">
        {CATEGORY_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <CategoryDot category={option.value} />
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
