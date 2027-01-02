"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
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
import { transactionsLink } from "@/lib/filters"
import { formatMoney, formatMonthName } from "@/lib/format"
import type { Category, Summary } from "@/lib/types"

// Only our own fixed category codes go in here, never text from an email.
const chartConfig: ChartConfig = CATEGORIES

export function CategoryDonut({ summary }: { summary: Summary }) {
  const router = useRouter()
  const { byCategory, thisMonth, monthly } = summary
  const { month } = monthly[monthly.length - 1]
  const toLink = (category: Category) => transactionsLink(month, { category })
  const slices = byCategory
    .filter((item) => item.total > 0)
    .map((item) => ({ ...item, fill: CATEGORIES[item.category].color }))

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="font-semibold">Spending by category</CardTitle>
        <CardDescription>{formatMonthName(month)}. Click a category to see its transactions.</CardDescription>
      </CardHeader>
      <CardContent>
        {slices.length === 0 ? (
          <EmptyState
            variant="chart"
            title="No spending in this month"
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
                    className="cursor-pointer"
                    // The keyboard uses the links below.
                    rootTabIndex={-1}
                    onClick={(_, index) => router.push(toLink(slices[index].category))}
                  />
                </PieChart>
              </ChartContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-base font-bold tabular-nums">{formatMoney(thisMonth)}</span>
                <span className="text-xs text-muted-foreground">total spent</span>
              </div>
            </div>

            <ul className="-mx-2 mt-4 grid gap-x-2 text-sm sm:grid-cols-2">
              {slices.map((slice) => (
                <li key={slice.category}>
                  <Link
                    href={toLink(slice.category)}
                    className="flex items-center gap-2 rounded-lg px-2 py-1 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <CategoryDot category={slice.category} />
                    <span className="text-muted-foreground">{CATEGORIES[slice.category].label}</span>
                    <span className="ml-auto font-medium whitespace-nowrap tabular-nums">
                      {formatMoney(slice.total)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  )
}
