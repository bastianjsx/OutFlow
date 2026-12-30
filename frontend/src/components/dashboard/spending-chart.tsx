"use client"

import { Area, AreaChart, CartesianGrid, XAxis, YAxis, type DotProps } from "recharts"
import { EmptyState } from "@/components/empty-state"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { formatMoney, formatMonth, formatShortMonth, formatShortRupiah } from "@/lib/format"
import type { Summary } from "@/lib/types"

const chartConfig = {
  total: { label: "Spending", color: "var(--color-primary)" },
} satisfies ChartConfig

function SquareDot({ cx, cy, size = 8 }: DotProps & { size?: number }) {
  if (cx == null || cy == null) return null
  return (
    <rect
      x={cx - size / 2}
      y={cy - size / 2}
      width={size}
      height={size}
      fill="var(--color-primary)"
      rx={1}
    />
  )
}

export function SpendingChart({ monthly }: { monthly: Summary["monthly"] }) {
  const total = monthly.reduce((sum, item) => sum + item.total, 0)

  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="font-semibold">Spending per month</CardTitle>
        <CardDescription>
          Last {monthly.length} months together:{" "}
          <span className="font-medium text-foreground tabular-nums">{formatMoney(total)}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0">
        {total === 0 ? (
          <EmptyState
            variant="chart"
            title="No spending yet"
            description="Add a transaction or confirm a receipt to see your chart."
            className="py-8"
          />
        ) : (
          <>
            <ChartContainer config={chartConfig} className="aspect-auto h-[260px] w-full">
              <AreaChart data={monthly} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="fillSpending" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--color-border)" strokeOpacity={0.5} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  tick={{ fill: "var(--color-muted-foreground)" }}
                  tickMargin={8}
                  padding={{ left: 12, right: 12 }}
                  tickFormatter={formatShortMonth}
                />
                <YAxis
                  width={64}
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  tick={{ fill: "var(--color-muted-foreground)" }}
                  tickFormatter={formatShortRupiah}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      hideIndicator
                      labelFormatter={(_, payload) => {
                        const item = payload[0]?.payload as { month: string } | undefined
                        return item && formatMonth(item.month)
                      }}
                      formatter={(value) => (
                        <span className="font-medium tabular-nums">{formatMoney(Number(value))}</span>
                      )}
                    />
                  }
                />
                <Area
                  dataKey="total"
                  type="linear"
                  stroke="var(--color-primary)"
                  strokeWidth={2}
                  fill="url(#fillSpending)"
                  dot={<SquareDot />}
                  activeDot={<SquareDot size={10} />}
                />
              </AreaChart>
            </ChartContainer>
            {/* The same numbers for screen readers. */}
            <table className="sr-only">
              <caption>Spending per month</caption>
              <tbody>
                {monthly.map((item) => (
                  <tr key={item.month}>
                    <th scope="row">{formatMonth(item.month)}</th>
                    <td>{formatMoney(item.total)}</td>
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
