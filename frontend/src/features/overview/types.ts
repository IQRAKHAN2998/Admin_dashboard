/** Shapes returned by GET /dashboard/summary. Mirrors backend/app/schemas/dashboard.py. */

export interface DashboardCounts {
  total_users: number
  active_users: number
  total_products: number
  low_stock_products: number
  orders_today: number
  pending_orders: number
  unread_notifications: number
}

export interface RecentOrder {
  id: number
  customer_name: string
  /** Decimal values arrive as strings so no precision is lost. */
  total_amount: string
  status: string
  created_at: string
}

export interface LowStockProduct {
  id: number
  name: string
  category: string
  stock: number
}

export interface DashboardNotification {
  id: number
  admin_id: number
  title: string
  message: string
  is_read: boolean
  created_at: string
}

export interface DashboardSummary {
  counts: DashboardCounts
  recent_orders: RecentOrder[]
  low_stock_products: LowStockProduct[]
  recent_unread_notifications: DashboardNotification[]
}
