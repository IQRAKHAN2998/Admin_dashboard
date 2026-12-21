import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatPeriodLabel } from '../../features/analytics/period'
import type { AnalyticsGrouping, RevenuePeriod } from '../../features/analytics/types'
import { formatMoney } from '../../lib/money'

interface RevenueChartProps {
  periods: RevenuePeriod[]
  grouping: AnalyticsGrouping
}

/** Revenue per period as an area chart. Hover or tap a point to see its exact amount. */
export function RevenueChart({ periods, grouping }: RevenueChartProps) {
  const data = periods.map((period) => ({
    label: formatPeriodLabel(period.period_start, grouping),
    // Numbers are used only to draw the chart. Totals shown to people come from the decimal strings.
    revenue: Number(period.revenue),
  }))

  return (
    <div role="img" aria-label="Revenue over time" className="h-72 w-full min-w-0 text-gray-500 dark:text-gray-400">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'currentColor' }} minTickGap={16} />
          <YAxis
            width={72}
            tick={{ fontSize: 12, fill: 'currentColor' }}
            tickFormatter={(value: number) => (value >= 1000 ? `${Math.round(value / 1000)}k` : String(value))}
          />
          <Tooltip formatter={(value) => formatMoney(Number(value))} />
          <Area type="monotone" dataKey="revenue" name="Revenue" stroke="#4f46e5" fill="#c7d2fe" fillOpacity={0.6} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
