/** Order and payment shapes. Mirrors backend/app/schemas/order.py. Decimal values arrive as strings so no precision is lost. */

export const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Pending',
  paid: 'Paid',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
}

export const PAYMENT_METHODS = ['card', 'bank_transfer', 'cash', 'wallet'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  card: 'Card',
  bank_transfer: 'Bank transfer',
  cash: 'Cash',
  wallet: 'Wallet',
}

/** Statuses a payment can be recorded with. Refunds are not supported in Step 12. */
export const RECORDABLE_PAYMENT_STATUSES = ['succeeded', 'pending', 'failed'] as const
export type RecordablePaymentStatus = (typeof RECORDABLE_PAYMENT_STATUSES)[number]

/** Every status the API can return. 'refunded' exists in the backend enum but cannot be recorded yet. */
export type TransactionStatus = RecordablePaymentStatus | 'refunded'

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  succeeded: 'Succeeded',
  pending: 'Pending',
  failed: 'Failed',
  refunded: 'Refunded',
}

export interface OrderItem {
  id: number
  order_id: number
  product_id: number
  quantity: number
  unit_price: string
  subtotal: string
}

/**
 * Order as returned by GET /orders and GET /orders/{id}.
 * paid_amount and balance_due count succeeded payments only. Pending payments are read from the transactions list.
 */
export interface Order {
  id: number
  user_id: number
  customer_name: string
  total_amount: string
  paid_amount: string
  balance_due: string
  status: OrderStatus
  /** Statuses the order may move to next. The UI shows only these. */
  allowed_transitions: OrderStatus[]
  created_at: string
  items: OrderItem[]
}

export interface Transaction {
  id: number
  order_id: number
  amount: string
  payment_method: PaymentMethod
  status: TransactionStatus
  created_at: string
}

/** One priced line from POST /orders/preview. */
export interface OrderPreviewLine {
  product_id: number
  product_name: string
  quantity: number
  unit_price: string
  subtotal: string
  stock_available: number
  sufficient_stock: boolean
}

/** Result of POST /orders/preview. Nothing is reserved or saved. */
export interface OrderPreview {
  lines: OrderPreviewLine[]
  total_amount: string
  can_place: boolean
  stock_warnings: string[]
}

export interface OrderItemWritePayload {
  product_id: number
  quantity: number
}

/** Body for POST /orders and POST /orders/preview. */
export interface OrderCreatePayload {
  user_id: number
  items: OrderItemWritePayload[]
}

/** Body for POST /orders/{id}/transactions. */
export interface TransactionWritePayload {
  amount: string
  payment_method: PaymentMethod
  status: RecordablePaymentStatus
}
