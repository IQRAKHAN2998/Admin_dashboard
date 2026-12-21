import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { AnalyticsFilters, AnalyticsReport } from './types'

export const analyticsKeys = {
  reports: ['analytics', 'report'] as const,
  report: (filters: AnalyticsFilters) => ['analytics', 'report', filters] as const,
}

/** Builds GET /analytics/report for the given range. Dates are sent exactly as chosen. */
export function buildReportPath(filters: AnalyticsFilters): string {
  const params = new URLSearchParams({
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    grouping: filters.grouping,
  })
  return `/analytics/report?${params.toString()}`
}

/** Read-only sales analytics. Every signed-in admin role may read it. */
export function useAnalyticsReport(filters: AnalyticsFilters, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: analyticsKeys.report(filters),
    queryFn: () => api.get<AnalyticsReport>(buildReportPath(filters)),
    enabled: options.enabled ?? true,
    // Keep the previous report on screen while a new range loads, so the page does not flash.
    placeholderData: keepPreviousData,
  })
}
