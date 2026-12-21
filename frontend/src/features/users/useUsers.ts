import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Page } from '../../types/api'
import type { CustomerOrder, User, UserStatus, UserWritePayload } from './types'

export const PAGE_SIZE = 10

export interface UserListFilters {
  search: string
  /** 'all' means no status filter. */
  status: UserStatus | 'all'
  page: number
}

export const usersKeys = {
  all: ['users'] as const,
  lists: ['users', 'list'] as const,
  list: (filters: UserListFilters) => ['users', 'list', filters] as const,
  detail: (userId: number) => ['users', 'detail', userId] as const,
  orders: (userId: number) => ['users', 'orders', userId] as const,
  ordersPage: (userId: number, page: number) => ['users', 'orders', userId, page] as const,
}

/** Builds GET /users with the current filters. Blank search and 'all' status are left out. */
export function buildUserListPath(filters: UserListFilters): string {
  const params = new URLSearchParams({ page: String(filters.page), page_size: String(PAGE_SIZE) })
  const search = filters.search.trim()
  if (search) params.set('search', search)
  if (filters.status !== 'all') params.set('status', filters.status)
  return `/users?${params.toString()}`
}

export function useUserList(filters: UserListFilters) {
  return useQuery({
    queryKey: usersKeys.list(filters),
    queryFn: () => api.get<Page<User>>(buildUserListPath(filters)),
    // Keep the previous page on screen while the next one loads, so the table does not flash.
    placeholderData: keepPreviousData,
  })
}

export function useUser(userId: number) {
  return useQuery({
    queryKey: usersKeys.detail(userId),
    queryFn: () => api.get<User>(`/users/${userId}`),
  })
}

export function useUserOrders(userId: number, page: number) {
  return useQuery({
    queryKey: usersKeys.ordersPage(userId, page),
    queryFn: () => api.get<Page<CustomerOrder>>(`/users/${userId}/orders?page=${page}&page_size=${PAGE_SIZE}`),
  })
}

export function useCreateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UserWritePayload) => api.post<User>('/users', payload),
    onSuccess: (user) => {
      queryClient.setQueryData(usersKeys.detail(user.id), user)
      void queryClient.invalidateQueries({ queryKey: usersKeys.lists })
    },
  })
}

export function useUpdateUser(userId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (changes: Partial<UserWritePayload>) => api.patch<User>(`/users/${userId}`, changes),
    onSuccess: (user) => {
      queryClient.setQueryData(usersKeys.detail(userId), user)
      void queryClient.invalidateQueries({ queryKey: usersKeys.lists })
    },
  })
}

export function useDeleteUser(userId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.delete<void>(`/users/${userId}`),
    onSuccess: () => {
      // The customer no longer exists, so drop its cached data instead of refetching it.
      queryClient.removeQueries({ queryKey: usersKeys.detail(userId) })
      queryClient.removeQueries({ queryKey: usersKeys.orders(userId) })
      void queryClient.invalidateQueries({ queryKey: usersKeys.lists })
    },
  })
}
