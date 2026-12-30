import { TriangleAlertIcon } from "lucide-react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type InputProps = {
  id: string
  "aria-invalid": boolean | undefined
  "aria-describedby": string | undefined
}

// A label, an input, and its messages. Screen readers read the messages with the input.
export function Field({
  id,
  label,
  isOptional = false,
  hint,
  warnings = [],
  error,
  className,
  children,
}: {
  id: string
  label: string
  isOptional?: boolean
  hint?: string
  warnings?: string[]
  error?: string
  className?: string
  children: (props: InputProps) => React.ReactNode
}) {
  const hasMessage = Boolean(error || hint || warnings.length)
  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={id}>
        {label}
        {isOptional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": hasMessage ? `${id}-message` : undefined,
      })}
      {hasMessage && (
        <div id={`${id}-message`} className="space-y-1 text-xs">
          {error && <p className="text-destructive">{error}</p>}
          {warnings.map((warning) => (
            <WarningText key={warning}>{warning}</WarningText>
          ))}
          {hint && <p className="text-muted-foreground">{hint}</p>}
        </div>
      )}
    </div>
  )
}

export function WarningText({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-3 shrink-0" />
      <span>{children}</span>
    </p>
  )
}
