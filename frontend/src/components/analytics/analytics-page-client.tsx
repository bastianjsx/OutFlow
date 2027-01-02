"use client"

import { useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { CategoryDonut } from "@/components/analytics/category-donut"
import { MonthComparison } from "@/components/analytics/month-comparison"
import { MonthPicker } from "@/components/analytics/month-picker"
import { PaymentSources } from "@/components/analytics/payment-sources"
import { ErrorState, RefreshFailed } from "@/components/error-state"
import { CardSkeleton } from "@/components/skeletons"
import { useLoad } from "@/hooks/use-load"
import { api } from "@/lib/api"
import { today } from "@/lib/format"
import { cn } from "@/lib/utils"

// The month is in the address, so it is still there after a refresh or "Back".
function useMonth() {
  const router = useRouter()
  const param = useSearchParams().get("month") ?? ""
  const current = today().slice(0, 7)
  // Anybody can type an address, so ignore a month that does not exist or has not started.
  const month = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(param) && param < current ? param : current
  const setMonth = (next: string) =>
    router.replace(next === current ? "/analytics" : `/analytics?month=${next}`, { scroll: false })
  return { month, current, setMonth }
}

export function AnalyticsPageClient() {
  const { month, current, setMonth } = useMonth()
  const load = useCallback(() => api.getSummary(month), [month])
  const { data, error, refreshError, isLoading, reload } = useLoad(load)

  return (
    <>
      <MonthPicker month={month} first={data?.firstMonth ?? month} last={current} onChange={setMonth} />
      {error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <RefreshFailed error={refreshError} onRetry={reload} />
          <div
            aria-busy={isLoading}
            className={cn(
              "grid gap-4 transition-opacity xl:grid-cols-2",
              data && isLoading && "opacity-60"
            )}
          >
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
      )}
    </>
  )
}
