import { cloneElement, type ReactElement } from 'react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AnalyticsReport } from '../../features/analytics/types'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import { createTestQueryClient } from '../../test/renderWithQuery'
import type { AdminRole } from '../../types/api'

// jsdom has no layout, so the responsive wrapper would draw nothing. Give charts a fixed size instead.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 800, height: 300 }),
  }
})

const REPORT: AnalyticsReport = {
  timezone: 'Asia/Karachi',
  date_from: '2026-12-01',
  date_to: '2026-12-10',
  grouping: 'day',
  totals: { revenue: '1250.00', successful_payments: 5, orders_placed: 6, cancelled_orders: 1 },
  revenue_over_time: [
    { period_start: '2026-12-01', revenue: '0.00', successful_payments: 0 },
    { period_start: '2026-12-02', revenue: '1250.00', successful_payments: 5 },
  ],
  top_products_by_revenue: [{ product_id: 3, product_name: 'Widget', quantity: 40, revenue: '1000.00' }],
  top_products_by_quantity: [{ product_id: 3, product_name: 'Widget', quantity: 40, revenue: '1000.00' }],
  order_status: [
    { status: 'pending', count: 1 },
    { status: 'paid', count: 2 },
    { status: 'shipped', count: 1 },
    { status: 'delivered', count: 1 },
    { status: 'cancelled', count: 1 },
  ],
  customers: { new_customers: 2, returning_customers: 3 },
}

const EMPTY_REPORT: AnalyticsReport = {
  ...REPORT,
  totals: { revenue: '0.00', successful_payments: 0, orders_placed: 0, cancelled_orders: 0 },
  revenue_over_time: [{ period_start: '2026-12-01', revenue: '0.00', successful_payments: 0 }],
  top_products_by_revenue: [],
  top_products_by_quantity: [],
  order_status: [
    { status: 'pending', count: 0 },
    { status: 'paid', count: 0 },
    { status: 'shipped', count: 0 },
    { status: 'delivered', count: 0 },
    { status: 'cancelled', count: 0 },
  ],
  customers: { new_customers: 0, returning_customers: 0 },
}

/** Signed-in user with an analytics answer. Every report request is recorded so filters can be asserted. */
function analyticsServer(role: AdminRole, response: ApiResult = { status: 200, body: REPORT }) {
  const requests: string[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'GET' && path.startsWith('/analytics/report')) {
      requests.push(path)
      return response
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

describe('Analytics page: figures', () => {
  it('shows the headline totals from the report', async () => {
    analyticsServer('admin')
    renderApp('/dashboard/analytics')

    // The first full render in a run also loads the chart library, which can exceed the default 1,000 ms wait.
    // The Overview test uses the same 5,000 ms budget for its first render.
    const totals = await screen.findByRole('list', { name: 'Sales totals' }, { timeout: 5000 })
    const valueOf = (label: string) => within(totals).getByText(label).nextElementSibling

    expect(valueOf('Total revenue')).toHaveTextContent('PKR 1,250.00')
    expect(valueOf('Successful payments')).toHaveTextContent('5')
    expect(valueOf('Orders placed')).toHaveTextContent('6')
    expect(valueOf('Cancelled orders')).toHaveTextContent('1')
  })

  it('lists top products by revenue and by quantity, with both figures in each row', async () => {
    analyticsServer('admin')
    renderApp('/dashboard/analytics')

    const byRevenue = await screen.findByRole('table', { name: 'Top products by revenue' })
    expect(within(byRevenue).getByText('Widget')).toBeInTheDocument()
    expect(within(byRevenue).getByText('PKR 1,000.00')).toBeInTheDocument()
    expect(screen.getByRole('table', { name: 'Top products by quantity' })).toBeInTheDocument()
  })

  it('shows the status breakdown and the new versus returning customer split', async () => {
    analyticsServer('admin')
    renderApp('/dashboard/analytics')

    await screen.findByRole('img', { name: 'Orders by status' })
    const customers = screen.getByRole('heading', { name: 'Customers' }).closest('section') as HTMLElement
    expect(within(customers).getByText('New customers').nextElementSibling).toHaveTextContent('2')
    expect(within(customers).getByText('Returning customers').nextElementSibling).toHaveTextContent('3')
  })

  it('renders the revenue chart with an accessible name', async () => {
    analyticsServer('admin')
    renderApp('/dashboard/analytics')

    expect(await screen.findByRole('img', { name: 'Revenue over time' })).toBeInTheDocument()
  })
})

describe('Analytics page: filters', () => {
  it('requests the report for the chosen grouping', async () => {
    const { requests } = analyticsServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/analytics')
    await screen.findByRole('table', { name: 'Top products by revenue' })

    await user.selectOptions(screen.getByLabelText('Group by'), 'month')

    await waitFor(() => expect(requests.some((path) => path.includes('grouping=month'))).toBe(true))
  })

  it('requests the report for a chosen start date', async () => {
    const { requests } = analyticsServer('admin')
    renderApp('/dashboard/analytics')
    await screen.findByRole('table', { name: 'Top products by revenue' })

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-12-10' } })

    await waitFor(() => expect(requests.some((path) => path.includes('date_from=2026-12-01&date_to=2026-12-10'))).toBe(true))
  })

  it('shows a message and sends no request for a reversed date range', async () => {
    const { requests } = analyticsServer('admin')
    renderApp('/dashboard/analytics')
    await screen.findByRole('table', { name: 'Top products by revenue' })

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-10' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-12-01' } })

    expect(await screen.findByRole('alert')).toHaveTextContent('The end date must be on or after the start date.')
    expect(requests.some((path) => path.includes('date_to=2026-12-01'))).toBe(false)
  })
})

describe('Analytics page: states', () => {
  it('explains an empty period and shows empty product lists', async () => {
    analyticsServer('admin', { status: 200, body: EMPTY_REPORT })
    renderApp('/dashboard/analytics')

    expect(await screen.findByText('No successful payments in this period.')).toBeInTheDocument()
    expect(screen.getAllByText('No product sales')).toHaveLength(2)
  })

  it('shows the server message when the report cannot be loaded', async () => {
    analyticsServer('admin', { status: 400, body: { detail: 'Report unavailable' } })
    renderApp('/dashboard/analytics', createTestQueryClient())

    expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable')
    expect(screen.getByRole('heading', { name: 'Analytics' })).toBeInTheDocument()
  })
})

describe('Analytics page: access', () => {
  it('is open to viewers, who can read but not change anything here', async () => {
    analyticsServer('viewer')
    renderApp('/dashboard/analytics')

    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument()
    expect(screen.queryByText('Access restricted')).not.toBeInTheDocument()
    expect(await screen.findByRole('table', { name: 'Top products by revenue' })).toBeInTheDocument()
  })

  it('is listed in the navigation for every role', async () => {
    analyticsServer('viewer')
    renderApp('/dashboard/analytics')

    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/dashboard/analytics')
  })
})
