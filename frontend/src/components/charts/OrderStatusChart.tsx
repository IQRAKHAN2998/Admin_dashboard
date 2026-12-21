import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ORDER_STATUS_LABELS } from '../../features/orders/types'
import type { OrderStatusCount } from '../../features/analytics/types'

interface OrderStatusChartProps {
  counts: OrderStatusCount[]
}

/** Number of orders placed in the range, by status. Every status is shown, including zero counts. */
export function OrderStatusChart({ counts }: OrderStatusChartProps) {
  const data = counts.map((item) => ({
    label: ORDER_STATUS_LABELS[item.status],
    orders: item.count,
  }))

  return (
    <div role="img" aria-label="Orders by status" className="h-64 w-full min-w-0 text-gray-500 dark:text-gray-400">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.15} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'currentColor' }} />
          <YAxis allowDecimals={false} width={40} tick={{ fontSize: 12, fill: 'currentColor' }} />
          <Tooltip />
          <Bar dataKey="orders" name="Orders" fill="#4f46e5" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
