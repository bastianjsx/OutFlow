"use client"

import { Pie, PieChart } from "recharts"
import { CategoryDot } from "@/components/category"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { CATEGORIES } from "@/lib/categories"
import { formatMoney } from "@/lib/format"
import type { CategoryTotal } from "@/lib/types"

// Only our own fixed category codes go in here, never text from an email.
const chartConfig: ChartConfig = CATEGORIES

export function CategoryDonut({
  byCategory,
  total,
}: {
  byCategory: CategoryTotal[]
  total: number
}) {
  const slices = byCategory
    .filter((item) => item.total > 0)
    .map((item) => ({ ...item, fill: CATEGORIES[item.category].color }))

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="font-semibold">Spending by category</CardTitle>
        <CardDescription>This month</CardDescription>
      </CardHeader>
      <CardContent>
        {slices.length === 0 ? (
          <EmptyState
            variant="chart"
            title="No spending this month"
            description="Add a transaction or confirm a receipt to see your categories."
          />
        ) : (
          <>
            <div className="relative mx-auto size-[260px]">
              <ChartContainer config={chartConfig} className="aspect-auto size-full">
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        hideLabel
                        nameKey="category"
                        formatter={(value, name) => (
                          <span className="flex flex-1 justify-between gap-3">
                            <span className="text-muted-foreground">
                              {chartConfig[String(name)]?.label}
                            </span>
                            <span className="font-medium tabular-nums">
                              {formatMoney(Number(value))}
                            </span>
                          </span>
                        )}
                      />
                    }
                  />
                  <Pie
                    data={slices}
                    dataKey="total"
                    nameKey="category"
                    innerRadius={82}
                    outerRadius={115}
                    stroke="var(--color-card)"
                    strokeWidth={2}
                    paddingAngle={slices.length > 1 ? 1 : 0}
                  />
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-bold tabular-nums">{formatMoney(total)}</span>
                <span className="text-xs text-muted-foreground">total spent</span>
              </div>
            </div>

            <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {slices.map((slice) => (
                <li key={slice.category} className="flex items-center gap-2">
                  <CategoryDot category={slice.category} />
                  <span className="text-muted-foreground">{CATEGORIES[slice.category].label}</span>
                  <span className="ml-auto font-medium whitespace-nowrap tabular-nums">
                    {formatMoney(slice.total)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}
