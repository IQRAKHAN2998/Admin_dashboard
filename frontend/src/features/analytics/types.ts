/** Analytics shapes. Mirrors backend/app/schemas/analytics.py. Decimal values arrive as strings so no precision is lost. */

import type { OrderStatus } from '../orders/types'

export type AnalyticsGrouping = 'day' | 'week' | 'month'

export const GROUPING_OPTIONS: readonly { value: AnalyticsGrouping; label: string }[] = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly (Monday start)' },
  { value: 'month', label: 'Monthly' },
]

/** Date range and grouping chosen on the Analytics page. Dates are Asia/Karachi calendar days, YYYY-MM-DD. */
export interface AnalyticsFilters {
  dateFrom: string
  dateTo: string
  grouping: AnalyticsGrouping
}

export interface AnalyticsTotals {
  revenue: string
  successful_payments: number
  orders_placed: number
  cancelled_orders: number
}

export interface RevenuePeriod {
  /** First day of the period as YYYY-MM-DD (day, Monday of the week, or first of the month). */
  period_start: string
  revenue: string
  successful_payments: number
}

export interface TopProduct {
  product_id: number
  product_name: string
  quantity: number
  revenue: string
}

export interface OrderStatusCount {
  status: OrderStatus
  count: number
}

export interface CustomerSplit {
  new_customers: number
  returning_customers: number
}

export interface AnalyticsReport {
  timezone: string
  date_from: string
  date_to: string
  grouping: AnalyticsGrouping
  totals: AnalyticsTotals
  revenue_over_time: RevenuePeriod[]
  top_products_by_revenue: TopProduct[]
  top_products_by_quantity: TopProduct[]
  order_status: OrderStatusCount[]
  customers: CustomerSplit
}
