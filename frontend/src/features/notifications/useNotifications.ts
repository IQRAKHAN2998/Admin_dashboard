import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Page } from '../../types/api'
import type { AppNotification, MarkAllReadResult, NotificationFilters, UnreadCount } from './types'

/** The topbar bell asks for the unread count this often. */
export const NOTIFICATION_POLL_INTERVAL_MS = 30_000
export const NOTIFICATION_PAGE_SIZE = 10

export const notificationKeys = {
  all: ['notifications'] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  list: (filters: NotificationFilters, page: number) => ['notifications', 'list', filters, page] as const,
}

/** Builds GET /notifications with the chosen filters. Read state 'unread' maps to is_read=false. */
export function buildNotificationListPath(filters: NotificationFilters, page: number): string {
  const params = new URLSearchParams({ page: String(page), page_size: String(NOTIFICATION_PAGE_SIZE) })
  if (filters.type !== 'all') params.set('type', filters.type)
  if (filters.read === 'unread') params.set('is_read', 'false')
  return `/notifications?${params.toString()}`
}

/** Unread count for the calling admin, polled while the bell is on screen. Stops when the bell unmounts. */
export function useUnreadCount() {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: () => api.get<UnreadCount>('/notifications/unread-count'),
    refetchInterval: NOTIFICATION_POLL_INTERVAL_MS,
  })
}

export function useNotificationList(filters: NotificationFilters, page: number) {
  return useQuery({
    queryKey: notificationKeys.list(filters, page),
    queryFn: () => api.get<Page<AppNotification>>(buildNotificationListPath(filters, page)),
    // Keep the previous page on screen while the next one loads.
    placeholderData: keepPreviousData,
  })
}

/** Every notification change also changes the unread count, so both are refreshed together. */
function useRefreshNotifications() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: notificationKeys.all })
}

export function useMarkNotificationRead() {
  const refresh = useRefreshNotifications()
  return useMutation({
    mutationFn: (notificationId: number) => api.patch<AppNotification>(`/notifications/${notificationId}/read`),
    onSuccess: () => refresh(),
  })
}

export function useMarkAllNotificationsRead() {
  const refresh = useRefreshNotifications()
  return useMutation({
    mutationFn: () => api.post<MarkAllReadResult>('/notifications/read-all'),
    onSuccess: () => refresh(),
  })
}
