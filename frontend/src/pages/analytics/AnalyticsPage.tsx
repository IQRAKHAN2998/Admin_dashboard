import { useState } from 'react'
import { OrderStatusChart } from '../../components/charts/OrderStatusChart'
import { RevenueChart } from '../../components/charts/RevenueChart'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { AnalyticsSummary } from '../../features/analytics/AnalyticsSummary'
import { REPORT_TIMEZONE, MAX_RANGE_DAYS, defaultRange, karachiToday, validateRange } from '../../features/analytics/period'
import { TopProductsTable } from '../../features/analytics/TopProductsTable'
import { useAnalyticsReport } from '../../features/analytics/useAnalyticsReport'
import { GROUPING_OPTIONS, type AnalyticsFilters, type AnalyticsGrouping } from '../../features/analytics/types'
import { ORDER_STATUS_LABELS } from '../../features/orders/types'
import { messageFor } from '../../lib/errors'
import { useDocumentTitle } from '../../lib/documentTitle'
import { readChoice, readDateOrDefault, useUrlParams, type ParamPatch } from '../../lib/urlState'

const GROUPING_VALUES = GROUPING_OPTIONS.map((option) => option.value)

/**
 * Sales analytics for a chosen date range. Read-only: every signed-in admin role can open it.
 * The range and grouping live in the URL (?from=&to=&grouping=). A value equal to the default is left out.
 */
export function AnalyticsPage() {
  useDocumentTitle('Analytics')
  // The default range is set once when the page opens, so it does not move if the page stays open past midnight.
  const [defaults] = useState(() => ({ ...defaultRange(karachiToday()), grouping: 'day' as AnalyticsGrouping }))
  const { searchParams, update } = useUrlParams()
  const filters: AnalyticsFilters = {
    dateFrom: readDateOrDefault(searchParams, 'from', defaults.dateFrom),
    dateTo: readDateOrDefault(searchParams, 'to', defaults.dateTo),
    grouping: readChoice(searchParams, 'grouping', GROUPING_VALUES, defaults.grouping),
  }
  const rangeError = validateRange(filters.dateFrom, filters.dateTo)
  const reportQuery = useAnalyticsReport(filters, { enabled: rangeError === undefined })
  const report = reportQuery.data

  function changeFilters(change: Partial<AnalyticsFilters>) {
    const patch: ParamPatch = {}
    if (change.dateFrom !== undefined) patch.from = change.dateFrom === defaults.dateFrom ? null : change.dateFrom
    if (change.dateTo !== undefined) patch.to = change.dateTo === defaults.dateTo ? null : change.dateTo
    if (change.grouping !== undefined) patch.grouping = change.grouping === defaults.grouping ? null : change.grouping
    update(patch)
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Analytics</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Revenue counts successful payments on orders that are not cancelled. Days are shown in {REPORT_TIMEZONE} time.
        </p>
      </div>

      <Card title="Date range" description={`Choose up to ${MAX_RANGE_DAYS} days.`}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Start date"
            type="date"
            value={filters.dateFrom}
            onChange={(event) => changeFilters({ dateFrom: event.target.value })}
          />
          <Input
            label="End date"
            type="date"
            value={filters.dateTo}
            onChange={(event) => changeFilters({ dateTo: event.target.value })}
          />
          <Select
            label="Group by"
            options={GROUPING_OPTIONS}
            value={filters.grouping}
            onChange={(event) => changeFilters({ grouping: event.target.value as AnalyticsGrouping })}
          />
        </div>
        {rangeError && (
          <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">
            {rangeError}
          </p>
        )}
      </Card>

      {rangeError === undefined && reportQuery.isPending && (
        <div className="flex justify-center py-10">
          <Spinner label="Loading analytics" />
        </div>
      )}

      {rangeError === undefined && reportQuery.isError && (
        <ErrorState
          message={messageFor(reportQuery.error)}
          onRetry={() => void reportQuery.refetch()}
          retrying={reportQuery.isRefetching}
        />
      )}

      {report && (
        // While a new range loads, the previous report stays visible but dimmed.
        <div className={`space-y-6 transition-opacity ${reportQuery.isPlaceholderData ? 'opacity-60' : ''}`}>
          <AnalyticsSummary totals={report.totals} />

          <Card
            title="Revenue over time"
            description={`${report.date_from} to ${report.date_to}, ${GROUPING_OPTIONS.find((option) => option.value === report.grouping)?.label.toLowerCase()}`}
          >
            {report.totals.successful_payments === 0 && (
              <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">No successful payments in this period.</p>
            )}
            <RevenueChart periods={report.revenue_over_time} grouping={report.grouping} />
          </Card>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card title="Top products by revenue" description="Order value of non-cancelled orders in this period" className="min-w-0">
              <TopProductsTable caption="Top products by revenue" products={report.top_products_by_revenue} />
            </Card>
            <Card title="Top products by quantity" className="min-w-0">
              <TopProductsTable caption="Top products by quantity" products={report.top_products_by_quantity} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card title="Orders by status" description="Orders placed in this period" className="min-w-0">
              <OrderStatusChart counts={report.order_status} />
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                {report.order_status.map((item) => (
                  <div key={item.status}>
                    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      {ORDER_STATUS_LABELS[item.status]}
                    </dt>
                    <dd className="mt-1 font-semibold text-gray-900 dark:text-gray-100">{item.count}</dd>
                  </div>
                ))}
              </dl>
            </Card>

            <Card title="Customers" description="Customers with a non-cancelled order in this period" className="min-w-0">
              <dl className="grid grid-cols-2 gap-6 text-sm">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">New customers</dt>
                  <dd className="mt-1 text-2xl font-semibold text-gray-900 dark:text-gray-100">{report.customers.new_customers}</dd>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">First order placed in this period</p>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Returning customers</dt>
                  <dd className="mt-1 text-2xl font-semibold text-gray-900 dark:text-gray-100">{report.customers.returning_customers}</dd>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Ordered before this period too</p>
                </div>
              </dl>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
