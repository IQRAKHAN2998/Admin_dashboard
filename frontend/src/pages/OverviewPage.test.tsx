import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DashboardSummary } from '../features/overview/types'
import { quickActionsFor } from '../features/overview/QuickActions'
import type { AnalyticsReport } from '../features/analytics/types'
import { adminFixture, healthy, mockApi } from '../test/mockApi'
import { renderApp } from '../test/renderApp'
import type { AdminRole } from '../types/api'

const POPULATED: DashboardSummary = {
  counts: {
    total_users: 12,
    active_users: 10,
    total_products: 40,
    low_stock_products: 3,
    orders_today: 4,
    pending_orders: 2,
    unread_notifications: 1,
  },
  recent_orders: [
    { id: 101, customer_name: 'Ada Lovelace', total_amount: '125.50', status: 'paid', created_at: '2026-12-15T10:00:00Z' },
  ],
  low_stock_products: [{ id: 7, name: 'Ceramic mug', category: 'Mugs', stock: 2 }],
  recent_unread_notifications: [
    {
      id: 5,
      admin_id: 1,
      title: 'Stock alert',
      message: 'Ceramic mug is below 5 units.',
      is_read: false,
      created_at: '2026-12-15T09:00:00Z',
    },
  ],
}

const EMPTY: DashboardSummary = {
  counts: {
    total_users: 0,
    active_users: 0,
    total_products: 0,
    low_stock_products: 0,
    orders_today: 0,
    pending_orders: 0,
    unread_notifications: 0,
  },
  recent_orders: [],
  low_stock_products: [],
  recent_unread_notifications: [],
}

/** Analytics answer for the revenue card. The card only shows the revenue total. */
const REVENUE_REPORT: AnalyticsReport = {
  timezone: 'Asia/Karachi',
  date_from: '2026-11-19',
  date_to: '2026-12-18',
  grouping: 'day',
  totals: { revenue: '1250.00', successful_payments: 5, orders_placed: 6, cancelled_orders: 1 },
  revenue_over_time: [],
  top_products_by_revenue: [],
  top_products_by_quantity: [],
  order_status: [],
  customers: { new_customers: 0, returning_customers: 0 },
}

/** Signed-in admin with a dashboard summary answer. Pass 'error' to make the summary request fail. */
function overviewServer(role: AdminRole, summary: DashboardSummary | 'error') {
  return mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'GET' && path.startsWith('/analytics/report')) return { status: 200, body: REVENUE_REPORT }
    if (method === 'GET' && path === '/dashboard/summary') {
      // 400 is not retried by the query client, so the error state appears straight away.
      return summary === 'error' ? { status: 400, body: { detail: 'Summary unavailable' } } : { status: 200, body: summary }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

describe('Overview page', () => {
  it('shows the seven KPI figures from the summary', async () => {
    overviewServer('admin', POPULATED)
    renderApp('/dashboard')

    const figures = await screen.findByRole('list', { name: 'Key figures' }, { timeout: 5000 })
    const valueOf = (label: string) => within(figures).getByText(label).nextElementSibling

    expect(valueOf('Total users')).toHaveTextContent('12')
    expect(valueOf('Active users')).toHaveTextContent('10')
    expect(valueOf('Total products')).toHaveTextContent('40')
    expect(valueOf('Low-stock products')).toHaveTextContent('3')
    expect(valueOf('Orders today')).toHaveTextContent('4')
    expect(valueOf('Pending orders')).toHaveTextContent('2')
    expect(valueOf('Unread notifications')).toHaveTextContent('1')
  })

  it('renders recent orders, low-stock products, and unread notifications', async () => {
    overviewServer('admin', POPULATED)
    renderApp('/dashboard')

    const orders = await screen.findByRole('table', { name: 'Recent orders' })
    expect(within(orders).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(orders).getByText('PKR 125.50')).toBeInTheDocument()

    expect(screen.getByText('Ceramic mug')).toBeInTheDocument()
    expect(screen.getByText('2 left')).toBeInTheDocument()

    expect(screen.getByText('Stock alert')).toBeInTheDocument()
    expect(screen.getByText('Ceramic mug is below 5 units.')).toBeInTheDocument()
  })

  it('shows an empty state for each list when there is no data', async () => {
    overviewServer('admin', EMPTY)
    renderApp('/dashboard')

    expect(await screen.findByText('No orders yet')).toBeInTheDocument()
    expect(screen.getByText('No low-stock products')).toBeInTheDocument()
    expect(screen.getByText('No unread notifications')).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: 'Recent orders' })).not.toBeInTheDocument()
  })

  it('shows the server message when the summary cannot be loaded', async () => {
    overviewServer('admin', 'error')
    renderApp('/dashboard')

    expect(await screen.findByRole('alert')).toHaveTextContent('Summary unavailable')
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument()
  })

  it('offers read-only links to viewers and no management links', async () => {
    overviewServer('viewer', POPULATED)
    renderApp('/dashboard')

    const actions = await screen.findByRole('region', { name: 'Quick actions' })
    expect(within(actions).getByRole('link', { name: 'View orders' })).toBeInTheDocument()
    expect(within(actions).queryByRole('link', { name: 'Manage customers' })).not.toBeInTheDocument()
    expect(within(actions).queryByRole('link', { name: 'Manage admins' })).not.toBeInTheDocument()
    expect(within(actions).getByText('Your role has read-only access to business data.')).toBeInTheDocument()
  })

  it('adds customer management for admins and admin management for super admins only', async () => {
    overviewServer('admin', POPULATED)
    const { unmount } = renderApp('/dashboard')

    let actions = await screen.findByRole('region', { name: 'Quick actions' })
    expect(within(actions).getByRole('link', { name: 'Manage customers' })).toBeInTheDocument()
    expect(within(actions).queryByRole('link', { name: 'Manage admins' })).not.toBeInTheDocument()
    unmount()

    overviewServer('super_admin', POPULATED)
    renderApp('/dashboard')

    actions = await screen.findByRole('region', { name: 'Quick actions' })
    expect(within(actions).getByRole('link', { name: 'Manage customers' })).toBeInTheDocument()
    expect(within(actions).getByRole('link', { name: 'Manage admins' })).toBeInTheDocument()
  })

  it('shows revenue for the last 30 days, with a link to the Analytics page', async () => {
    overviewServer('viewer', POPULATED)
    renderApp('/dashboard')

    const heading = await screen.findByRole('heading', { name: 'Revenue, last 30 days' })
    const card = heading.closest('section') as HTMLElement
    expect(await within(card).findByText('PKR 1,250.00')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'View analytics' })).toHaveAttribute('href', '/dashboard/analytics')
  })

  it('computes quick actions from the role alone', () => {
    const labelsFor = (role: AdminRole | undefined) => quickActionsFor(role).map((action) => action.label)

    expect(labelsFor('viewer')).toEqual(['View orders', 'View products', 'View notifications'])
    expect(labelsFor('admin')).toContain('Manage customers')
    expect(labelsFor('admin')).not.toContain('Manage admins')
    expect(labelsFor('super_admin')).toContain('Manage admins')
    expect(labelsFor(undefined)).toEqual(['View orders', 'View products', 'View notifications'])
  })
})
