"use client"

import { CategoryDonut } from "@/components/analytics/category-donut"
import { MonthComparison } from "@/components/analytics/month-comparison"
import { ErrorState } from "@/components/error-state"
import { CardSkeleton } from "@/components/skeletons"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"

export function AnalyticsPageClient() {
  const { data, error, reload } = useLoad(api.getSummary)

  if (error) return <ErrorState message={error} onRetry={reload} />
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {data ? (
        <>
          <CategoryDonut byCategory={data.byCategory} total={data.thisMonth} />
          <MonthComparison summary={data} />
        </>
      ) : (
        <>
          <CardSkeleton />
          <CardSkeleton />
        </>
      )}
    </div>
  )
}
