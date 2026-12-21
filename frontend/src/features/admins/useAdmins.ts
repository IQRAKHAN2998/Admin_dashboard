import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Admin, AdminRole, Page } from '../../types/api'

/** Admin accounts, managed by super admins. Mirrors backend/app/api/admins.py and schemas/admin.py. */

export const ADMIN_PAGE_SIZE = 10

export type ActiveFilter = 'all' | 'active' | 'inactive'

export interface AdminFilters {
  search: string
  role: 'all' | AdminRole
  active: ActiveFilter
}

export const INITIAL_ADMIN_FILTERS: AdminFilters = { search: '', role: 'all', active: 'all' }

export interface NewAdmin {
  name: string
  email: string
  password: string
  role: AdminRole
}

export interface AdminChanges {
  name?: string
  role?: AdminRole
  is_active?: boolean
}

export const adminKeys = {
  all: ['admins'] as const,
  list: (filters: AdminFilters, page: number) => ['admins', 'list', filters, page] as const,
}

/** Builds GET /admins. Empty filters are left out so the server applies its defaults. */
export function buildAdminListPath(filters: AdminFilters, page: number): string {
  const params = new URLSearchParams({ page: String(page), page_size: String(ADMIN_PAGE_SIZE) })
  const search = filters.search.trim()
  if (search) params.set('search', search)
  if (filters.role !== 'all') params.set('role', filters.role)
  if (filters.active === 'active') params.set('is_active', 'true')
  if (filters.active === 'inactive') params.set('is_active', 'false')
  return `/admins?${params.toString()}`
}

export function useAdminList(filters: AdminFilters, page: number) {
  return useQuery({
    queryKey: adminKeys.list(filters, page),
    queryFn: () => api.get<Page<Admin>>(buildAdminListPath(filters, page)),
    placeholderData: keepPreviousData,
  })
}

export function useCreateAdmin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: NewAdmin) => api.post<Admin>('/admins', body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

export function useUpdateAdmin() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, changes }: { id: number; changes: AdminChanges }) => api.patch<Admin>(`/admins/${id}`, changes),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}
