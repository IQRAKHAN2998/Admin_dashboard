import type { DashboardCounts } from './types'

const KPI_FIELDS: { key: keyof DashboardCounts; label: string }[] = [
  { key: 'total_users', label: 'Total users' },
  { key: 'active_users', label: 'Active users' },
  { key: 'total_products', label: 'Total products' },
  { key: 'low_stock_products', label: 'Low-stock products' },
  { key: 'orders_today', label: 'Orders today' },
  { key: 'pending_orders', label: 'Pending orders' },
  { key: 'unread_notifications', label: 'Unread notifications' },
]

interface KpiCardsProps {
  counts: DashboardCounts
}

export function KpiCards({ counts }: KpiCardsProps) {
  return (
    <ul aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {KPI_FIELDS.map(({ key, label }) => (
        <li
          key={key}
          className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900"
        >
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{label}</p>
          <p className="mt-2 text-3xl font-semibold text-gray-900 dark:text-gray-100">{counts[key]}</p>
        </li>
      ))}
    </ul>
  )
}
