import { CircleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl bg-card px-4 py-12 text-center ring-1 ring-foreground/10",
        className
      )}
    >
      <CircleAlertIcon aria-hidden className="size-8 text-destructive" />
      <p className="max-w-sm text-sm">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  )
}

// Above data that is still useful, when loading it again failed.
export function RefreshFailed({ error, onRetry }: { error: string | undefined; onRetry: () => void }) {
  if (!error) return null
  return (
    <div
      role="alert"
      className="sticky top-2 z-20 flex items-center gap-2.5 rounded-lg bg-card py-2 pr-2 pl-3 text-sm shadow-md ring-1 ring-foreground/10"
    >
      <CircleAlertIcon aria-hidden className="size-4 shrink-0 text-destructive" />
      <p className="min-w-0 flex-1">Couldn&apos;t refresh. What you see may be out of date.</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </div>
  )
}
