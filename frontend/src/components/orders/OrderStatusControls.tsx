import { useState } from 'react'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { ORDER_STATUS_LABELS, type Order, type OrderStatus } from '../../features/orders/types'
import { useUpdateOrderStatus } from '../../features/orders/useOrders'
import { messageFor } from '../../lib/errors'

export const STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  pending: 'warning',
  paid: 'info',
  shipped: 'info',
  delivered: 'success',
  cancelled: 'danger',
}

/** Button text for each status an order can move to. */
const TRANSITION_LABELS: Record<OrderStatus, string> = {
  pending: 'Mark as pending',
  paid: 'Mark as paid',
  shipped: 'Mark as shipped',
  delivered: 'Mark as delivered',
  cancelled: 'Cancel order',
}

interface OrderStatusControlsProps {
  order: Order
}

/** Shows only the transitions the backend allows for the current status. The server checks again on every change. */
export function OrderStatusControls({ order }: OrderStatusControlsProps) {
  const updateStatus = useUpdateOrderStatus(order.id)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function change(status: OrderStatus) {
    setError(null)
    try {
      await updateStatus.mutateAsync(status)
      setConfirmCancel(false)
    } catch (err) {
      setError(messageFor(err))
      setConfirmCancel(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 dark:text-gray-300">
        Current status: <Badge tone={STATUS_TONES[order.status]}>{ORDER_STATUS_LABELS[order.status]}</Badge>
      </p>

      {order.allowed_transitions.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">No further status changes are allowed.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {order.allowed_transitions.map((status) => (
            <Button
              key={status}
              variant={status === 'cancelled' ? 'danger' : 'secondary'}
              loading={updateStatus.isPending}
              onClick={() => (status === 'cancelled' ? setConfirmCancel(true) : void change(status))}
            >
              {TRANSITION_LABELS[status]}
            </Button>
          ))}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {error}
        </p>
      )}

      <Modal
        open={confirmCancel}
        title="Cancel this order?"
        onClose={() => setConfirmCancel(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmCancel(false)} disabled={updateStatus.isPending}>
              Keep order
            </Button>
            <Button variant="danger" loading={updateStatus.isPending} onClick={() => void change('cancelled')}>
              Cancel order
            </Button>
          </>
        }
      >
        <p>Cancelling returns the stock reserved for every item on this order. This cannot be undone.</p>
      </Modal>
    </div>
  )
}
