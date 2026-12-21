import { Badge } from '../../components/ui/Badge'
import { EmptyState } from '../../components/ui/EmptyState'
import type { LowStockProduct } from './types'

interface LowStockListProps {
  products: LowStockProduct[]
}

export function LowStockList({ products }: LowStockListProps) {
  if (products.length === 0) {
    return <EmptyState title="No low-stock products" description="Every product is above the low-stock threshold." />
  }

  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      {products.map((product) => (
        <li key={product.id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-gray-900 dark:text-gray-100">{product.name}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{product.category}</p>
          </div>
          <Badge tone="warning">{product.stock} left</Badge>
        </li>
      ))}
    </ul>
  )
}
