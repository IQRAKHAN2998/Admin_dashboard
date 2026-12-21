import { EmptyState } from '../../components/ui/EmptyState'
import { formatMoney } from '../../lib/money'
import type { TopProduct } from './types'

interface TopProductsTableProps {
  caption: string
  /** Already ranked by the caller (by revenue or by quantity). Rank numbers follow this order. */
  products: TopProduct[]
}

/** Top products for the range, in the order given. Both quantity and revenue are shown for every row. */
export function TopProductsTable({ caption, products }: TopProductsTableProps) {
  if (products.length === 0) {
    return <EmptyState title="No product sales" description="No non-cancelled orders in this period." />
  }

  return (
    <div className="overflow-x-auto">
      <table aria-label={caption} className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
        <thead>
          <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <th scope="col" className="py-2 pr-4">Rank</th>
            <th scope="col" className="py-2 pr-4">Product</th>
            <th scope="col" className="py-2 pr-4 text-right">Quantity sold</th>
            <th scope="col" className="py-2 text-right">Revenue</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {products.map((product, index) => (
            <tr key={product.product_id}>
              <td className="py-3 pr-4 text-gray-500 dark:text-gray-400">{index + 1}</td>
              <td className="py-3 pr-4 font-medium text-gray-900 dark:text-gray-100">{product.product_name}</td>
              <td className="py-3 pr-4 text-right text-gray-700 dark:text-gray-300">{product.quantity}</td>
              <td className="py-3 text-right text-gray-900 dark:text-gray-100">{formatMoney(product.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
