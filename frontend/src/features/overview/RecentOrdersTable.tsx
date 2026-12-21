import { EmptyState } from '../../components/ui/EmptyState'
import { useAuth } from '../../lib/auth'
import { formatAmount, formatDateTime } from './formatters'
import type { RecentOrder } from './types'

interface RecentOrdersTableProps {
  orders: RecentOrder[]
}

export function RecentOrdersTable({ orders }: RecentOrdersTableProps) {
  const { displayTimezone } = useAuth()
  if (orders.length === 0) {
    return <EmptyState title="No orders yet" description="Orders will appear here once customers place them." />
  }

  return (
    <div className="overflow-x-auto">
      <table aria-label="Recent orders" className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
        <thead>
          <tr>
            <th scope="col" className="px-3 py-2 text-left text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
              Order
            </th>
            <th scope="col" className="px-3 py-2 text-left text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
              Customer
            </th>
            <th scope="col" className="px-3 py-2 text-right text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
              Total
            </th>
            <th scope="col" className="px-3 py-2 text-left text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
              Status
            </th>
            <th scope="col" className="px-3 py-2 text-left text-xs font-semibold uppercase text-gray-500 dark:text-gray-400">
              Placed
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="whitespace-nowrap px-3 py-2 text-sm text-gray-700 dark:text-gray-300">#{order.id}</td>
              <td className="whitespace-nowrap px-3 py-2 text-sm text-gray-900 dark:text-gray-100">{order.customer_name}</td>
              <td className="whitespace-nowrap px-3 py-2 text-right text-sm text-gray-700 dark:text-gray-300">
                {formatAmount(order.total_amount)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-sm capitalize text-gray-700 dark:text-gray-300">{order.status}</td>
              <td className="whitespace-nowrap px-3 py-2 text-sm text-gray-500 dark:text-gray-400">
                {formatDateTime(order.created_at, displayTimezone)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
