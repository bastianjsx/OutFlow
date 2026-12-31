"use client"

import { CategoryDonut } from "@/components/analytics/category-donut"
import { MonthComparison } from "@/components/analytics/month-comparison"
import { PaymentSources } from "@/components/analytics/payment-sources"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { CardSkeleton } from "@/components/skeletons"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"

export function AnalyticsPageClient() {
  const { data, error, refreshError, reload } = useLoad(api.getSummary)

  if (error) return <ErrorState message={error} onRetry={reload} />
  return (
    <>
      <RefreshFailed error={refreshError} onRetry={reload} />
      <div className="grid gap-4 xl:grid-cols-2">
        {data ? (
          <>
            <CategoryDonut summary={data} />
            <MonthComparison summary={data} />
            <PaymentSources summary={data} />
          </>
        ) : (
          <>
            <CardSkeleton />
            <CardSkeleton />
          </>
        )}
      </div>
    </>
  )
}
