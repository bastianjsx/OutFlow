import { Input } from "@/components/ui/input"
import { groupDigits } from "@/lib/format"

const MAX_DIGITS = 12

// Shows "35.000" while you type 35000.
export function RupiahInput({
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string
  onChange: (value: string) => void
}) {
  // "caret" is where you type. It must stay behind the same digit when dots appear or disappear.
  function update(input: HTMLInputElement, text: string, caret: number) {
    const next = groupDigits(text.replace(/\D/g, "").slice(0, MAX_DIGITS))
    let digitsLeft = text.slice(0, caret).replace(/\D/g, "").length
    let position = 0
    while (digitsLeft > 0 && position < next.length) {
      if (/\d/.test(next[position])) digitsLeft--
      position++
    }
    // React leaves the input alone when it already shows the new value, so the caret stays.
    input.value = next
    input.setSelectionRange(position, position)
    onChange(next)
  }

  return (
    <Input
      placeholder="35.000"
      autoComplete="off"
      {...props}
      inputMode="numeric"
      value={value}
      onChange={({ target }) => update(target, target.value, target.selectionStart ?? target.value.length)}
      onPaste={(event) => {
        event.preventDefault()
        const input = event.currentTarget
        // "Rp 35.000,00" is 35000, not 3500000.
        const pasted = event.clipboardData.getData("text").trim().replace(/[.,]\d{1,2}$/, "")
        const before = input.value.slice(0, input.selectionStart ?? 0) + pasted
        update(input, before + input.value.slice(input.selectionEnd ?? 0), before.length)
      }}
    />
  )
}
