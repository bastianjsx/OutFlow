"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { CATEGORIES } from "@/lib/categories"
import { formatMoney, formatMonthName, formatShortRupiah } from "@/lib/format"
import type { Summary } from "@/lib/types"

export function MonthComparison({ summary }: { summary: Summary }) {
  const [before, chosen] = summary.monthly.slice(-2).map((item) => formatMonthName(item.month))
  const chartConfig = {
    lastMonth: { label: before, color: "var(--color-muted-foreground)" },
    thisMonth: { label: chosen, color: "var(--color-primary)" },
  } satisfies ChartConfig
  const lastMonth = new Map(summary.byCategoryLastMonth.map((item) => [item.category, item.total]))
  // Categories without spending in both months are left out.
  const rows = summary.byCategory
    .map((item) => ({
      name: CATEGORIES[item.category].label,
      thisMonth: item.total,
      lastMonth: lastMonth.get(item.category) ?? 0,
    }))
    .filter((row) => row.thisMonth > 0 || row.lastMonth > 0)

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="font-semibold">Compared with the month before</CardTitle>
        <CardDescription className="flex flex-wrap gap-x-4 gap-y-1">
          <LegendItem color="bg-primary" label={chosen} total={summary.thisMonth} />
          <LegendItem color="bg-muted-foreground/40" label={before} total={summary.lastMonth} />
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0">
        {rows.length === 0 ? (
          <EmptyState
            variant="chart"
            title="Nothing to compare yet"
            description="This chart needs spending in one of the two months."
          />
        ) : (
          <>
            <ChartContainer
              config={chartConfig}
              className="aspect-auto w-full"
              style={{ height: rows.length * 44 + 32 }}
            >
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 0, right: 12, bottom: 0, left: 0 }}
                barGap={2}
              >
                <CartesianGrid horizontal={false} stroke="var(--color-border)" strokeOpacity={0.5} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={104}
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  tick={{ fill: "var(--color-muted-foreground)" }}
                />
                <XAxis
                  type="number"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  tick={{ fill: "var(--color-muted-foreground)" }}
                  tickCount={4}
                  tickFormatter={formatShortRupiah}
                />
                <ChartTooltip
                  cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => {
                        const row = payload[0]?.payload as { name: string } | undefined
                        return row?.name
                      }}
                      formatter={(value, name) => (
                        <span className="flex flex-1 justify-between gap-3">
                          <span className="text-muted-foreground">
                            {name === "thisMonth" ? chosen : before}
                          </span>
                          <span className="font-medium tabular-nums">
                            {formatMoney(Number(value))}
                          </span>
                        </span>
                      )}
                    />
                  }
                />
                <Bar
                  dataKey="thisMonth"
                  fill="var(--color-primary)"
                  radius={[0, 4, 4, 0]}
                  barSize={12}
                />
                <Bar
                  dataKey="lastMonth"
                  fill="var(--color-muted-foreground)"
                  fillOpacity={0.4}
                  radius={[0, 4, 4, 0]}
                  barSize={12}
                />
              </BarChart>
            </ChartContainer>
            {/* The same numbers for screen readers. */}
            <table className="sr-only">
              <caption>Spending per category</caption>
              <thead>
                <tr>
                  <th scope="col">Category</th>
                  <th scope="col">{chosen}</th>
                  <th scope="col">{before}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    <td>{formatMoney(row.thisMonth)}</td>
                    <td>{formatMoney(row.lastMonth)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function LegendItem({ color, label, total }: { color: string; label: string; total: number }) {
  return (
    <span className="flex items-center gap-1.5 text-xs">
      <span aria-hidden className={`size-2 rounded-full ${color}`} />
      {label}
      <span className="font-medium text-foreground tabular-nums">{formatMoney(total)}</span>
    </span>
  )
}
