import type { Column } from '../ui/Table'
import { PaginatedTable } from '../ui/Table'
import { formatAmount, formatDateTime } from '../../features/overview/formatters'
import { PAGE_SIZE } from '../../features/users/useUsers'
import type { CustomerOrder } from '../../features/users/types'
import { useAuth } from '../../lib/auth'

const buildColumns = (timeZone: string): Column<CustomerOrder>[] => [
  { key: 'order', header: 'Order', render: (order) => `#${order.id}` },
  { key: 'placed', header: 'Placed', render: (order) => formatDateTime(order.created_at, timeZone) },
  {
    key: 'items',
    header: 'Units',
    render: (order) => order.items.reduce((sum, item) => sum + item.quantity, 0),
  },
  { key: 'total', header: 'Total', render: (order) => formatAmount(order.total_amount) },
  { key: 'status', header: 'Status', render: (order) => <span className="capitalize">{order.status}</span> },
]

interface UserOrderTableProps {
  orders: CustomerOrder[]
  total: number
  page: number
  isLoading: boolean
  error: string | undefined
  /** Retries a failed load of this page of history. */
  onRetry?: () => void
  retrying?: boolean
  onPageChange: (page: number) => void
}

/** A customer's order history, one page at a time. The server does the paging. */
export function UserOrderTable({ orders, total, page, isLoading, error, onRetry, retrying = false, onPageChange }: UserOrderTableProps) {
  const { displayTimezone } = useAuth()
  return (
    <PaginatedTable
      columns={buildColumns(displayTimezone)}
      rows={orders}
      getRowKey={(order) => order.id}
      total={total}
      page={page}
      pageSize={PAGE_SIZE}
      onPageChange={onPageChange}
      isLoading={isLoading}
      loadingLabel="Loading order history"
      error={error}
      onRetry={onRetry}
      retrying={retrying}
      emptyTitle="No orders yet"
      emptyDescription="Orders placed by this customer will appear here."
    />
  )
}
