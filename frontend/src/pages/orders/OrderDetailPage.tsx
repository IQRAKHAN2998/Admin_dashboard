import { Link, useParams } from 'react-router-dom'
import type { ReactNode } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Spinner } from '../../components/ui/Spinner'
import { OrderItemProduct } from '../../components/orders/OrderItemProduct'
import { OrderStatusControls, STATUS_TONES } from '../../components/orders/OrderStatusControls'
import { RecordPaymentForm } from '../../components/orders/RecordPaymentForm'
import { formatDateTime } from '../../features/overview/formatters'
import { fromMinorUnits, paymentPosition } from '../../features/orders/amounts'
import {
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_STATUS_LABELS,
  type Transaction,
} from '../../features/orders/types'
import { useOrder, useOrderCustomer, useOrderTransactions } from '../../features/orders/useOrders'
import { USER_STATUS_LABELS } from '../../features/users/types'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { formatMoney } from '../../lib/money'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import { ErrorState } from '../../components/ui/ErrorState'

const NOT_FOUND_MESSAGE = 'This order could not be found.'
const LOAD_FAILED_MESSAGE = 'The order could not be loaded. Please try again.'
const LOADING_VALUE = 'Loading…'
const UNAVAILABLE_VALUE = 'Unavailable'

/** Checks the id from the URL before any data is requested. */
export function OrderDetailPage() {
  const { orderId: orderIdParam } = useParams()
  const orderId = Number(orderIdParam)
  if (!Number.isInteger(orderId) || orderId <= 0) {
    return <EmptyState title="Order not found" description={NOT_FOUND_MESSAGE} />
  }
  return <OrderDetail orderId={orderId} />
}

function OrderDetail({ orderId }: { orderId: number }) {
  const { admin, displayTimezone } = useAuth()
  const orderQuery = useOrder(orderId)
  const transactionsQuery = useOrderTransactions(orderId)
  const order = orderQuery.data
  const customerQuery = useOrderCustomer(order?.user_id)
  useDocumentTitle(order ? `Order #${order.id}` : 'Order')

  if (orderQuery.isError) {
    const notFound = orderQuery.error instanceof ApiError && orderQuery.error.status === 404
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState
          message={notFound ? NOT_FOUND_MESSAGE : LOAD_FAILED_MESSAGE}
          onRetry={notFound ? undefined : () => void orderQuery.refetch()}
          retrying={orderQuery.isRefetching}
        />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="flex justify-center py-16">
        <Spinner label="Loading order" />
      </div>
    )
  }

  const writable = canWrite(admin?.role)
  const transactions: Transaction[] | undefined = transactionsQuery.data
  // Pending payments come from the transactions list. Until it loads, the figures that depend on it are not shown.
  const position = transactions ? paymentPosition(order.balance_due, transactions) : null
  // If the payments list failed, these figures say so instead of looking as if they are still loading.
  const paymentFallback = transactionsQuery.isError ? UNAVAILABLE_VALUE : LOADING_VALUE
  const customer = customerQuery.data
  // Recording is allowed only with write access, on an open order, and once the payments list has loaded.
  const recordablePosition = writable && order.status !== 'cancelled' ? position : null

  // The Record payment slot: the form when allowed, otherwise a short note explaining why not.
  let recordPaymentSlot: ReactNode = null
  if (recordablePosition) {
    recordPaymentSlot = (
      <Card title="Record payment" className="min-w-0">
        <RecordPaymentForm orderId={order.id} amountStillPayableMinor={recordablePosition.amountStillPayableMinor} />
      </Card>
    )
  } else if (!writable) {
    recordPaymentSlot = (
      <Card title="Record payment" className="min-w-0">
        <p className="text-sm text-gray-500 dark:text-gray-400">Only admins can record payments.</p>
      </Card>
    )
  } else if (order.status === 'cancelled') {
    recordPaymentSlot = (
      <Card title="Record payment" className="min-w-0">
        <p className="text-sm text-gray-500 dark:text-gray-400">Payments cannot be recorded on a cancelled order.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <BackLink />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Order #{order.id}</h1>
            <Badge tone={STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">Placed {formatDateTime(order.created_at, displayTimezone)}</p>
        </div>
      </div>

      {/* Two columns on desktop, one column on small screens. Sections appear in this order on both. */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2">
        <Card title="Customer" className="min-w-0">
          <dl className="space-y-4 text-sm">
            <Field label="Name" value={customer?.name ?? order.customer_name} />
            {customer && (
              <>
                <Field label="Email" value={customer.email} />
                <Field label="Phone" value={customer.phone ?? '—'} />
                <Field label="Customer status" value={USER_STATUS_LABELS[customer.status]} />
              </>
            )}
          </dl>
          <Link to={`/dashboard/users/${order.user_id}`} className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
            View customer
          </Link>
        </Card>

        <Card title="Items" className="min-w-0">
          <div className="overflow-x-auto">
            <table aria-label="Order items" className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  <th scope="col" className="py-2 pr-4">Product</th>
                  <th scope="col" className="py-2 pr-4">Quantity</th>
                  <th scope="col" className="py-2 pr-4">Unit price</th>
                  <th scope="col" className="py-2">Line total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {order.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-3 pr-4">
                      <OrderItemProduct productId={item.product_id} />
                    </td>
                    <td className="py-3 pr-4 text-gray-700 dark:text-gray-300">{item.quantity}</td>
                    <td className="py-3 pr-4 text-gray-700 dark:text-gray-300">{formatMoney(item.unit_price)}</td>
                    <td className="py-3 text-gray-900 dark:text-gray-100">{formatMoney(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold text-gray-900 dark:text-gray-100">
                  <td colSpan={3} className="py-3 pr-4 text-right">
                    Order total
                  </td>
                  <td className="py-3">{formatMoney(order.total_amount)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>

        <Card title="Payment history" className="min-w-0">
          {transactionsQuery.isPending ? (
            <div className="flex justify-center py-8">
              <Spinner label="Loading payments" />
            </div>
          ) : transactionsQuery.isError ? (
            <ErrorState
              message={messageFor(transactionsQuery.error)}
              onRetry={() => void transactionsQuery.refetch()}
              retrying={transactionsQuery.isRefetching}
            />
          ) : transactions && transactions.length > 0 ? (
            <div className="overflow-x-auto">
              <table aria-label="Payment history" className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
                <thead>
                  <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                    <th scope="col" className="py-2 pr-4">Recorded</th>
                    <th scope="col" className="py-2 pr-4">Method</th>
                    <th scope="col" className="py-2 pr-4">Status</th>
                    <th scope="col" className="py-2">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td className="py-3 pr-4 text-gray-700 dark:text-gray-300">{formatDateTime(transaction.created_at, displayTimezone)}</td>
                      <td className="py-3 pr-4 text-gray-700 dark:text-gray-300">{PAYMENT_METHOD_LABELS[transaction.payment_method]}</td>
                      <td className="py-3 pr-4">
                        <Badge tone={transaction.status === 'succeeded' ? 'success' : transaction.status === 'failed' ? 'danger' : 'warning'}>
                          {TRANSACTION_STATUS_LABELS[transaction.status]}
                        </Badge>
                      </td>
                      <td className="py-3 text-gray-900 dark:text-gray-100">{formatMoney(transaction.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="No payments yet" description="Payments recorded for this order will appear here." />
          )}
        </Card>

        <Card title="Payments" className="min-w-0">
          <dl className="space-y-4 text-sm">
            <Field label="Order total" value={formatMoney(order.total_amount)} />
            <Field label="Paid (succeeded)" value={formatMoney(order.paid_amount)} />
            <Field label="Balance due (succeeded only)" value={formatMoney(order.balance_due)} />
            <Field
              label="Pending payments"
              value={position ? formatMoney(fromMinorUnits(position.pendingMinor)) : paymentFallback}
            />
            <Field
              label="Amount still payable"
              value={position ? formatMoney(fromMinorUnits(position.amountStillPayableMinor)) : paymentFallback}
              hint="Balance due minus pending payments"
            />
          </dl>
        </Card>

        <Card title="Status" className="min-w-0">
          {writable ? (
            <OrderStatusControls order={order} />
          ) : (
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Current status: <span className="font-medium">{ORDER_STATUS_LABELS[order.status]}</span>
            </p>
          )}
        </Card>

        {recordPaymentSlot}
      </div>
    </div>
  )
}

function Field({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-1 text-gray-900 dark:text-gray-100">{value}</dd>
      {hint && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/dashboard/orders" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
      ← Back to orders
    </Link>
  )
}
