import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import { CustomerPicker, type CustomerChoice } from '../../components/orders/CustomerPicker'
import { STATUS_TONES } from '../../components/orders/OrderStatusControls'
import { Badge } from '../../components/ui/Badge'
import { formatDateTime } from '../../features/overview/formatters'
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type Order } from '../../features/orders/types'
import {
  PAGE_SIZE,
  useOrderCustomer,
  useOrderList,
  type OrderListFilters,
  type OrderStatusFilter,
} from '../../features/orders/useOrders'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { formatMoney } from '../../lib/money'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import {
  pageParam,
  readChoice,
  readDate,
  readId,
  readPage,
  useClampPage,
  useUrlParams,
  type ParamPatch,
} from '../../lib/urlState'

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...ORDER_STATUSES.map((status) => ({ value: status, label: ORDER_STATUS_LABELS[status] })),
]

const DATE_RANGE_MESSAGE = 'The end date must be on or after the start date.'
const DATE_RANGE_TABLE_MESSAGE = 'Choose a valid date range to see orders.'

const buildColumns = (timeZone: string): Column<Order>[] => [
  {
    key: 'order',
    header: 'Order',
    render: (order) => (
      <Link to={`/dashboard/orders/${order.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
        #{order.id}
      </Link>
    ),
  },
  { key: 'date', header: 'Date', render: (order) => formatDateTime(order.created_at, timeZone) },
  {
    key: 'customer',
    header: 'Customer',
    render: (order) => (
      <Link to={`/dashboard/users/${order.user_id}`} className="text-indigo-600 hover:underline dark:text-indigo-400">
        {order.customer_name}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (order) => <Badge tone={STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>,
  },
  { key: 'total', header: 'Total', render: (order) => formatMoney(order.total_amount) },
  { key: 'paid', header: 'Paid', render: (order) => formatMoney(order.paid_amount) },
  { key: 'balance', header: 'Balance due', render: (order) => formatMoney(order.balance_due) },
]

/**
 * Orders list with status, customer, and date filters. Pending payments appear on the order detail page.
 * Filters and page live in the URL (?status=&customer=&created_from=&created_to=&page=).
 */
export function OrdersPage() {
  useDocumentTitle('Orders')
  const navigate = useNavigate()
  const { admin, displayTimezone } = useAuth()
  const { searchParams, update } = useUrlParams()
  const filters: OrderListFilters = {
    status: readChoice(searchParams, 'status', ORDER_STATUSES, 'all'),
    userId: readId(searchParams, 'customer'),
    createdFrom: readDate(searchParams, 'created_from'),
    createdTo: readDate(searchParams, 'created_to'),
    page: readPage(searchParams),
  }
  // The URL holds only the customer's id. The name is known right after picking one; after a reload it is looked up.
  const [pickedCustomer, setPickedCustomer] = useState<CustomerChoice | null>(null)
  const knownCustomer = pickedCustomer !== null && pickedCustomer.id === filters.userId ? pickedCustomer : null
  const customerLookup = useOrderCustomer(knownCustomer === null && filters.userId !== null ? filters.userId : undefined)
  const selectedCustomer: CustomerChoice | null =
    filters.userId === null
      ? null
      : (knownCustomer ?? { id: filters.userId, name: customerLookup.data?.name ?? `Customer #${filters.userId}` })

  // A reversed date range is shown on the date field and is never sent to the server.
  const rangeError =
    filters.createdFrom && filters.createdTo && filters.createdTo < filters.createdFrom ? DATE_RANGE_MESSAGE : undefined
  const ordersQuery = useOrderList(filters, { enabled: rangeError === undefined })
  const writable = canWrite(admin?.role)
  useClampPage({
    page: filters.page,
    total: ordersQuery.data?.total,
    pageSize: PAGE_SIZE,
    ready: ordersQuery.isSuccess && !ordersQuery.isPlaceholderData,
    onClamp: (lastPage) => update({ page: pageParam(lastPage) }, { replace: true }),
  })

  // Filters always go back to page 1, so the page never shows an empty out-of-range result.
  function changeFilters(change: Partial<Omit<OrderListFilters, 'page'>>) {
    const patch: ParamPatch = { page: null }
    if (change.status !== undefined) patch.status = change.status === 'all' ? null : change.status
    if (change.userId !== undefined) patch.customer = change.userId === null ? null : String(change.userId)
    if (change.createdFrom !== undefined) patch.created_from = change.createdFrom || null
    if (change.createdTo !== undefined) patch.created_to = change.createdTo || null
    update(patch)
  }

  const queryError = ordersQuery.isError ? messageFor(ordersQuery.error) : undefined
  const hasFilters = filters.status !== 'all' || filters.userId !== null || filters.createdFrom !== '' || filters.createdTo !== ''

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Orders</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Track order status, payments, and balances.</p>
        </div>
        {writable && <Button onClick={() => navigate('/dashboard/orders/new')}>New order</Button>}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Select
          label="Status"
          options={STATUS_FILTER_OPTIONS}
          value={filters.status}
          onChange={(event) => changeFilters({ status: event.target.value as OrderStatusFilter })}
        />
        <CustomerPicker
          label="Customer"
          selected={selectedCustomer}
          onSelect={(choice) => {
            setPickedCustomer(choice)
            changeFilters({ userId: choice.id })
          }}
          onClear={() => {
            setPickedCustomer(null)
            changeFilters({ userId: null })
          }}
        />
        <Input
          label="Created from"
          type="date"
          value={filters.createdFrom}
          hint="UTC calendar day"
          onChange={(event) => changeFilters({ createdFrom: event.target.value })}
        />
        <Input
          label="Created to"
          type="date"
          value={filters.createdTo}
          hint="UTC calendar day, inclusive"
          error={rangeError}
          onChange={(event) => changeFilters({ createdTo: event.target.value })}
        />
      </div>

      <PaginatedTable
        columns={buildColumns(displayTimezone)}
        rows={rangeError ? [] : (ordersQuery.data?.items ?? [])}
        getRowKey={(order) => order.id}
        total={rangeError ? 0 : (ordersQuery.data?.total ?? 0)}
        page={filters.page}
        pageSize={PAGE_SIZE}
        onPageChange={(page) => update({ page: pageParam(page) })}
        isLoading={!rangeError && ordersQuery.isPending}
        loadingLabel="Loading orders"
        error={rangeError ? DATE_RANGE_TABLE_MESSAGE : queryError}
        onRetry={rangeError ? undefined : () => void ordersQuery.refetch()}
        retrying={ordersQuery.isRefetching}
        emptyTitle="No orders found"
        emptyDescription={
          hasFilters ? 'Try a different status, customer, or date range.' : 'Orders you create will appear here.'
        }
      />
    </div>
  )
}
