import { Card } from '../components/ui/Card'
import { ErrorState } from '../components/ui/ErrorState'
import { Spinner } from '../components/ui/Spinner'
import { ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useDocumentTitle } from '../lib/documentTitle'
import { RevenueSummaryCard } from '../features/analytics/RevenueSummaryCard'
import { KpiCards } from '../features/overview/KpiCards'
import { LowStockList } from '../features/overview/LowStockList'
import { QuickActions } from '../features/overview/QuickActions'
import { RecentNotifications } from '../features/overview/RecentNotifications'
import { RecentOrdersTable } from '../features/overview/RecentOrdersTable'
import { useDashboardSummary } from '../features/overview/useDashboardSummary'

const LOAD_FAILED_MESSAGE = 'The overview could not be loaded. Please try again.'

export function OverviewPage() {
  useDocumentTitle('Overview')
  const { admin } = useAuth()
  const summary = useDashboardSummary()

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Overview</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">A snapshot of customers, orders, and inventory.</p>
      </div>

      {summary.isPending && (
        <div className="flex justify-center py-10">
          <Spinner label="Loading overview" />
        </div>
      )}

      {summary.isError && (
        <ErrorState
          message={summary.error instanceof ApiError ? summary.error.message : LOAD_FAILED_MESSAGE}
          onRetry={() => void summary.refetch()}
          retrying={summary.isRefetching}
        />
      )}

      {summary.data && (
        <>
          <KpiCards counts={summary.data.counts} />

          <RevenueSummaryCard />

          <Card>
            <QuickActions role={admin?.role} />
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card title="Recent orders" className="min-w-0 lg:col-span-2">
              <RecentOrdersTable orders={summary.data.recent_orders} />
            </Card>
            <Card title="Low-stock products">
              <LowStockList products={summary.data.low_stock_products} />
            </Card>
            <Card title="Unread notifications" className="lg:col-span-3">
              <RecentNotifications notifications={summary.data.recent_unread_notifications} />
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
