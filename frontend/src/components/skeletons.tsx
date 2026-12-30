import { Skeleton } from "@/components/ui/skeleton"

export function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {[1, 2, 3, 4].map((key) => (
        <Skeleton key={key} className="h-16 rounded-xl" />
      ))}
    </div>
  )
}

export function RowsSkeleton() {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">Loading…</span>
      {[1, 2, 3, 4, 5, 6].map((key) => (
        <Skeleton key={key} className="h-14 rounded-lg" />
      ))}
    </div>
  )
}

export function CardSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}
