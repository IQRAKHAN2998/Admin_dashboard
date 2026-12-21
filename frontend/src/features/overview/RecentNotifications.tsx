import { EmptyState } from '../../components/ui/EmptyState'
import { useAuth } from '../../lib/auth'
import { formatDateTime } from './formatters'
import type { DashboardNotification } from './types'

interface RecentNotificationsProps {
  notifications: DashboardNotification[]
}

export function RecentNotifications({ notifications }: RecentNotificationsProps) {
  const { displayTimezone } = useAuth()
  if (notifications.length === 0) {
    return <EmptyState title="No unread notifications" description="You are all caught up." />
  }

  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      {notifications.map((notification) => (
        <li key={notification.id} className="py-3">
          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{notification.title}</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">{notification.message}</p>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{formatDateTime(notification.created_at, displayTimezone)}</p>
        </li>
      ))}
    </ul>
  )
}
