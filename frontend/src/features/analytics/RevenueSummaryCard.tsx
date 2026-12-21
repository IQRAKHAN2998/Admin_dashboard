import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Spinner } from '../../components/ui/Spinner'
import { formatMoney } from '../../lib/money'
import { defaultRange, karachiToday } from './period'
import type { AnalyticsFilters } from './types'
import { useAnalyticsReport } from './useAnalyticsReport'

/** Revenue for the default range (last 30 Asia/Karachi days), with a link to the full Analytics page. */
export function RevenueSummaryCard() {
  // The range is fixed when the card mounts, so refreshes during one visit do not move the window.
  const filters = useMemo<AnalyticsFilters>(() => ({ ...defaultRange(karachiToday()), grouping: 'day' }), [])
  const reportQuery = useAnalyticsReport(filters)

  return (
    <Card title="Revenue, last 30 days" description="Successful payments, Asia/Karachi time">
      {reportQuery.isPending ? (
        <div className="flex justify-center py-6">
          <Spinner label="Loading revenue" />
        </div>
      ) : reportQuery.isError ? (
        <ErrorState
          message="Revenue could not be loaded."
          onRetry={() => void reportQuery.refetch()}
          retrying={reportQuery.isRefetching}
        />
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{formatMoney(reportQuery.data?.totals.revenue ?? '0')}</p>
          <Link to="/dashboard/analytics" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
            View analytics
          </Link>
        </div>
      )}
    </Card>
  )
}
