import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Select'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import { formatDateTime } from '../../features/overview/formatters'
import {
  NOTIFICATION_TYPE_OPTIONS,
  NOTIFICATION_TYPE_LABELS,
  type AppNotification,
  type NotificationFilters,
  type NotificationKind,
  type ReadFilter,
} from '../../features/notifications/types'
import {
  NOTIFICATION_PAGE_SIZE,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationList,
  useUnreadCount,
} from '../../features/notifications/useNotifications'
import { messageFor } from '../../lib/errors'
import { useAuth } from '../../lib/auth'
import { useDocumentTitle } from '../../lib/documentTitle'
import { pageParam, readChoice, readPage, useClampPage, useUrlParams, type ParamPatch } from '../../lib/urlState'

const READ_OPTIONS: readonly { value: ReadFilter; label: string }[] = [
  { value: 'all', label: 'All notifications' },
  { value: 'unread', label: 'Unread only' },
]

const TYPE_VALUES = Object.keys(NOTIFICATION_TYPE_LABELS) as NotificationKind[]
const READ_VALUES = ['unread'] as const

/**
 * The admin's own notifications. Every signed-in admin role can use it; a notification only ever lists for its recipient.
 * Filters and page live in the URL (?type=&read=&page=).
 */
export function NotificationsPage() {
  useDocumentTitle('Notifications')
  const { displayTimezone } = useAuth()
  const { searchParams, update } = useUrlParams()
  const filters: NotificationFilters = {
    type: readChoice(searchParams, 'type', TYPE_VALUES, 'all'),
    read: readChoice(searchParams, 'read', READ_VALUES, 'all'),
  }
  const page = readPage(searchParams)
  const listQuery = useNotificationList(filters, page)
  useClampPage({
    page,
    total: listQuery.data?.total,
    pageSize: NOTIFICATION_PAGE_SIZE,
    ready: listQuery.isSuccess && !listQuery.isPlaceholderData,
    onClamp: (lastPage) => update({ page: pageParam(lastPage) }, { replace: true }),
  })
  const unreadQuery = useUnreadCount()
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  const unread = unreadQuery.data?.unread ?? 0
  const actionError = markRead.error ?? markAll.error
  const busy = markRead.isPending || markAll.isPending

  // Changing a filter starts again from page 1, so the page never shows an empty out-of-range result.
  function changeFilters(change: Partial<NotificationFilters>) {
    const patch: ParamPatch = { page: null }
    if (change.type !== undefined) patch.type = change.type === 'all' ? null : change.type
    if (change.read !== undefined) patch.read = change.read === 'all' ? null : change.read
    update(patch)
  }

  const columns: Column<AppNotification>[] = [
    {
      key: 'notification',
      header: 'Notification',
      render: (notification) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900 dark:text-gray-100">{notification.title}</p>
          <p className="text-sm text-gray-600 dark:text-gray-400">{notification.message}</p>
          {notification.link && (
            <Link
              to={notification.link}
              aria-label={`Open ${notification.title}`}
              className="mt-1 inline-block text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Open
            </Link>
          )}
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (notification) => <Badge tone="info">{NOTIFICATION_TYPE_LABELS[notification.type]}</Badge>,
    },
    { key: 'received', header: 'Received', render: (notification) => formatDateTime(notification.created_at, displayTimezone) },
    {
      key: 'status',
      header: 'Status',
      render: (notification) =>
        notification.is_read ? <Badge tone="neutral">Read</Badge> : <Badge tone="warning">Unread</Badge>,
    },
    {
      key: 'action',
      header: 'Actions',
      render: (notification) =>
        notification.is_read ? null : (
          <Button
            variant="ghost"
            disabled={busy}
            aria-label={`Mark "${notification.title}" as read`}
            onClick={() => markRead.mutate(notification.id)}
          >
            Mark as read
          </Button>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Notifications</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {unread === 0 ? 'You have no unread notifications.' : `${unread} unread`}
          </p>
        </div>
        <Button variant="secondary" disabled={busy || unread === 0} loading={markAll.isPending} onClick={() => markAll.mutate()}>
          Mark all as read
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Type"
          options={NOTIFICATION_TYPE_OPTIONS}
          value={filters.type}
          onChange={(event) => changeFilters({ type: event.target.value as NotificationFilters['type'] })}
        />
        <Select
          label="Show"
          options={READ_OPTIONS}
          value={filters.read}
          onChange={(event) => changeFilters({ read: event.target.value as ReadFilter })}
        />
      </div>

      {actionError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {messageFor(actionError)}
        </p>
      )}

      <PaginatedTable
        columns={columns}
        rows={listQuery.data?.items ?? []}
        getRowKey={(notification) => notification.id}
        total={listQuery.data?.total ?? 0}
        page={page}
        pageSize={NOTIFICATION_PAGE_SIZE}
        onPageChange={(next) => update({ page: pageParam(next) })}
        isLoading={listQuery.isPending}
        loadingLabel="Loading notifications"
        error={listQuery.isError ? messageFor(listQuery.error) : undefined}
        onRetry={() => void listQuery.refetch()}
        retrying={listQuery.isRefetching}
        emptyTitle="No notifications"
        emptyDescription={
          filters.type !== 'all' || filters.read === 'unread'
            ? 'Try a different type or show all notifications.'
            : 'Alerts for stock, large orders, failed payments, and customer changes will appear here.'
        }
      />
    </div>
  )
}
