import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { DashboardSummary } from './types'

export const DASHBOARD_SUMMARY_KEY = ['dashboard', 'summary'] as const

/**
 * Overview figures for the signed-in admin. The query is removed on logout and login with the other
 * per-user cache entries, so the next person never sees these numbers.
 */
export function useDashboardSummary() {
  return useQuery({
    queryKey: DASHBOARD_SUMMARY_KEY,
    queryFn: () => api.get<DashboardSummary>('/dashboard/summary'),
  })
}
