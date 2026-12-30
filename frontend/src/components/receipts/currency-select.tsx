import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const COMMON = ["IDR", "USD", "SGD", "MYR", "EUR", "GBP", "AUD", "JPY"]
const names = new Intl.DisplayNames("en", { type: "currency" })
const ALL = [
  ...COMMON,
  ...Intl.supportedValuesOf("currency").filter((code) => !COMMON.includes(code)),
].map((code) => ({ value: code, label: `${code} · ${names.of(code)}` }))

export function CurrencySelect({
  value,
  onChange,
  ...props
}: {
  value: string | null
  onChange: (currency: string) => void
  id: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}) {
  return (
    <Select items={ALL} value={value} onValueChange={(next) => next && onChange(next)}>
      <SelectTrigger {...props} className="w-full">
        <SelectValue placeholder="Choose a currency" />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-72">
        {ALL.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
