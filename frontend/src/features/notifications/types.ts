/** Notification shapes. Mirrors backend/app/schemas/notification.py and backend/app/models/enums.py (NotificationType). */

export type NotificationKind = 'general' | 'low_stock' | 'large_order' | 'failed_payment' | 'account_change'

export const NOTIFICATION_TYPE_LABELS: Record<NotificationKind, string> = {
  general: 'General',
  low_stock: 'Low stock',
  large_order: 'Large order',
  failed_payment: 'Failed payment',
  account_change: 'Account change',
}

export const NOTIFICATION_TYPE_OPTIONS: readonly { value: string; label: string }[] = [
  { value: 'all', label: 'All types' },
  ...(Object.keys(NOTIFICATION_TYPE_LABELS) as NotificationKind[]).map((kind) => ({
    value: kind,
    label: NOTIFICATION_TYPE_LABELS[kind],
  })),
]

export type ReadFilter = 'all' | 'unread'

export interface NotificationFilters {
  type: 'all' | NotificationKind
  read: ReadFilter
}

export interface AppNotification {
  id: number
  admin_id: number
  type: NotificationKind
  title: string
  message: string
  /** In-app path such as /dashboard/orders/12, or null when there is nowhere to go. */
  link: string | null
  is_read: boolean
  created_at: string
}

export interface UnreadCount {
  unread: number
}

export interface MarkAllReadResult {
  updated: number
}
