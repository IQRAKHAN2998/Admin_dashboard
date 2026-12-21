import { formatMoney } from '../../lib/money'
import type { AnalyticsTotals } from './types'

interface AnalyticsSummaryProps {
  totals: AnalyticsTotals
}

/** Headline figures for the selected range. Revenue counts successful payments on non-cancelled orders. */
export function AnalyticsSummary({ totals }: AnalyticsSummaryProps) {
  const figures: { label: string; value: string; hint?: string }[] = [
    { label: 'Total revenue', value: formatMoney(totals.revenue), hint: 'Successful payments on non-cancelled orders' },
    { label: 'Successful payments', value: String(totals.successful_payments) },
    { label: 'Orders placed', value: String(totals.orders_placed) },
    { label: 'Cancelled orders', value: String(totals.cancelled_orders) },
  ]

  return (
    <ul aria-label="Sales totals" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {figures.map((figure) => (
        <li key={figure.label} className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">{figure.label}</p>
          <p className="mt-2 text-2xl font-semibold text-gray-900 dark:text-gray-100">{figure.value}</p>
          {figure.hint && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{figure.hint}</p>}
        </li>
      ))}
    </ul>
  )
}
