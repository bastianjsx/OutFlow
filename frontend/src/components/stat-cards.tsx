import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export type Stat = {
  label: string
  value: string
  note?: string
  icon: LucideIcon
  tone?: "in" | "out"
}

const TONES = {
  in: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  out: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
}

export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex items-center gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
        >
          <div
            className={cn(
              "hidden size-9 shrink-0 items-center justify-center rounded-full sm:flex",
              stat.tone ? TONES[stat.tone] : "bg-muted text-muted-foreground"
            )}
          >
            <stat.icon aria-hidden className="size-4" />
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="text-sm font-semibold tracking-tight tabular-nums sm:text-base">
              {stat.value}
            </dd>
            {stat.note && <dd className="text-xs text-muted-foreground">{stat.note}</dd>}
          </div>
        </div>
      ))}
    </dl>
  )
}
