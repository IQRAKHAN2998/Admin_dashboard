import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Page } from '../../types/api'
import { usersKeys } from '../users/useUsers'
import type { User } from '../users/types'
import type {
  Order,
  OrderCreatePayload,
  OrderItemWritePayload,
  OrderPreview,
  OrderStatus,
  Transaction,
  TransactionWritePayload,
} from './types'

export const PAGE_SIZE = 10

export type OrderStatusFilter = OrderStatus | 'all'

export interface OrderListFilters {
  status: OrderStatusFilter
  /** Null means every customer. */
  userId: number | null
  /** Inclusive UTC calendar dates in YYYY-MM-DD form, or an empty string. */
  createdFrom: string
  createdTo: string
  page: number
}

export const ordersKeys = {
  all: ['orders'] as const,
  lists: ['orders', 'list'] as const,
  list: (filters: OrderListFilters) => ['orders', 'list', filters] as const,
  detail: (orderId: number) => ['orders', 'detail', orderId] as const,
  transactions: (orderId: number) => ['orders', 'transactions', orderId] as const,
}

/** Builds GET /orders with the current filters. Empty filters are left out. */
export function buildOrderListPath(filters: OrderListFilters): string {
  const params = new URLSearchParams({ page: String(filters.page), page_size: String(PAGE_SIZE) })
  if (filters.status !== 'all') params.set('status', filters.status)
  if (filters.userId !== null) params.set('user_id', String(filters.userId))
  if (filters.createdFrom) params.set('created_from', filters.createdFrom)
  if (filters.createdTo) params.set('created_to', filters.createdTo)
  return `/orders?${params.toString()}`
}

export function useOrderList(filters: OrderListFilters, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ordersKeys.list(filters),
    queryFn: () => api.get<Page<Order>>(buildOrderListPath(filters)),
    enabled: options.enabled ?? true,
    // Keep the previous page on screen while the next one loads, so the table does not flash.
    placeholderData: keepPreviousData,
  })
}

export function useOrder(orderId: number) {
  return useQuery({
    queryKey: ordersKeys.detail(orderId),
    queryFn: () => api.get<Order>(`/orders/${orderId}`),
  })
}

export function useOrderTransactions(orderId: number) {
  return useQuery({
    queryKey: ordersKeys.transactions(orderId),
    queryFn: () => api.get<Transaction[]>(`/orders/${orderId}/transactions`),
  })
}

/** The customer behind an order, for email, phone and status. Waits until the order has loaded. */
export function useOrderCustomer(userId: number | undefined) {
  return useQuery({
    queryKey: usersKeys.detail(userId ?? 0),
    queryFn: () => api.get<User>(`/users/${userId}`),
    enabled: userId !== undefined,
  })
}

/** Live total and stock check. Reads only: the backend reserves nothing. */
export function requestOrderPreview(items: OrderItemWritePayload[]): Promise<OrderPreview> {
  return api.post<OrderPreview>('/orders/preview', { items })
}

export function useCreateOrder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: OrderCreatePayload) => api.post<Order>('/orders', payload),
    onSuccess: (order) => {
      queryClient.setQueryData(ordersKeys.detail(order.id), order)
      void queryClient.invalidateQueries({ queryKey: ordersKeys.lists })
    },
  })
}

export function useUpdateOrderStatus(orderId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (status: OrderStatus) => api.patch<Order>(`/orders/${orderId}/status`, { status }),
    onSuccess: (order) => {
      queryClient.setQueryData(ordersKeys.detail(orderId), order)
      void queryClient.invalidateQueries({ queryKey: ordersKeys.lists })
    },
  })
}

export function useRecordPayment(orderId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: TransactionWritePayload) => api.post<Transaction>(`/orders/${orderId}/transactions`, payload),
    onSuccess: async () => {
      // Refresh the order (balance, paid amount) and its payment history together, so the screen never mixes old and new.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ordersKeys.detail(orderId) }),
        queryClient.invalidateQueries({ queryKey: ordersKeys.transactions(orderId) }),
        queryClient.invalidateQueries({ queryKey: ordersKeys.lists }),
      ])
    },
  })
}
