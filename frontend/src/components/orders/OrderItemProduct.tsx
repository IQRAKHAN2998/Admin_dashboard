import { Link } from 'react-router-dom'
import { useProduct } from '../../features/products/useProducts'

interface OrderItemProductProps {
  productId: number
}

/**
 * Product name for one order line, linked to its product detail page.
 * Uses the existing product lookup, so product data is shared with the Products pages.
 * The order item API has no product names; this component fills that gap on the client.
 */
export function OrderItemProduct({ productId }: OrderItemProductProps) {
  const productQuery = useProduct(productId)
  const detailPath = `/dashboard/products/${productId}`

  if (productQuery.isPending) {
    return <span className="text-gray-500 dark:text-gray-400">Loading…</span>
  }

  // If the lookup fails, keep the old ID label so the line is still shown and still links to the product.
  const label = productQuery.data?.name ?? `Product #${productId}`

  return (
    <Link to={detailPath} className="text-indigo-600 hover:underline dark:text-indigo-400">
      {label}
    </Link>
  )
}
