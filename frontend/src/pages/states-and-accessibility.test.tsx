import { cloneElement, type ReactElement } from 'react'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AnalyticsReport } from '../features/analytics/types'
import type { User } from '../features/users/types'
import { accessibilityProblems } from '../test/axe'
import { adminFixture, healthy, mockApi, type ApiResult } from '../test/mockApi'
import { renderApp } from '../test/renderApp'
import type { AdminRole } from '../types/api'

// jsdom has no layout, so the responsive wrapper would draw nothing. Give charts a fixed size instead.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 800, height: 300 }),
  }
})

/**
 * Phase 5 page checks: retry from error states, per-page tab titles, and automated accessibility checks on the
 * main pages (landmarks included, so the region rule is on here).
 */

const ADA: User = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-05T10:00:00Z',
}

const EMPTY_PAGE = { items: [], total: 0, page: 1, page_size: 10 }

const EMPTY_SUMMARY = {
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

const EMPTY_REPORT: AnalyticsReport = {
  timezone: 'Asia/Karachi',
  date_from: '2026-12-01',
  date_to: '2026-12-10',
  grouping: 'day',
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

const SETTINGS = { display_timezone: 'Asia/Karachi', default_currency: 'PKR', low_stock_threshold: 5 }

/** Every page answers with empty data, so the page renders its normal layout without any records. */
function emptyEverything(role: AdminRole, overrides: Record<string, ApiResult> = {}) {
  return mockApi(({ method, path }) => {
    const key = `${method} ${path.split('?')[0]}`
    if (overrides[key]) return overrides[key]
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') {
      return { status: 200, body: { ...adminFixture(role), display_timezone: 'Asia/Karachi' } }
    }
    if (method === 'GET' && path === '/settings') return { status: 200, body: SETTINGS }
    if (method === 'GET' && path === '/dashboard/summary') return { status: 200, body: EMPTY_SUMMARY }
    if (method === 'GET' && path.startsWith('/analytics/report')) return { status: 200, body: EMPTY_REPORT }
    if (method === 'GET' && path === '/products/categories') return { status: 200, body: [] }
    if (method === 'GET' && path === '/notifications/unread-count') return { status: 200, body: { unread: 0 } }
    if (method === 'GET' && path.includes('?')) return { status: 200, body: EMPTY_PAGE }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

describe('Retry from error states', () => {
  it('retries a failed customer list', async () => {
    let attempts = 0
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (method === 'GET' && path.startsWith('/users?')) {
        attempts += 1
        if (attempts === 1) return { status: 400, body: { detail: 'Customers unavailable' } }
        return { status: 200, body: { items: [ADA], total: 1, page: 1, page_size: 10 } }
      }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const user = userEvent.setup()
    renderApp('/dashboard/users')

    expect(await screen.findByRole('alert')).toHaveTextContent('Customers unavailable')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('link', { name: 'Ada Lovelace' })).toBeInTheDocument()
    expect(attempts).toBe(2)
  })

  it('retries a failed overview', async () => {
    let attempts = 0
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (method === 'GET' && path === '/dashboard/summary') {
        attempts += 1
        if (attempts === 1) return { status: 400, body: { detail: 'Summary unavailable' } }
        return { status: 200, body: EMPTY_SUMMARY }
      }
      if (method === 'GET' && path.startsWith('/analytics/report')) return { status: 200, body: EMPTY_REPORT }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const user = userEvent.setup()
    renderApp('/dashboard')

    expect(await screen.findByRole('alert')).toHaveTextContent('Summary unavailable')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('heading', { name: 'Recent orders' })).toBeInTheDocument()
    expect(attempts).toBe(2)
  })

  it('retries a failed analytics report', async () => {
    let attempts = 0
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (method === 'GET' && path.startsWith('/analytics/report')) {
        attempts += 1
        if (attempts === 1) return { status: 400, body: { detail: 'Report unavailable' } }
        return { status: 200, body: EMPTY_REPORT }
      }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const user = userEvent.setup()
    renderApp('/dashboard/analytics')

    expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable')
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('list', { name: 'Sales totals' })).toBeInTheDocument()
    expect(attempts).toBe(2)
  })
})

describe('Per-page document titles', () => {
  it.each([
    ['/dashboard', 'Overview', 'Overview'],
    ['/dashboard/users', 'Users', 'Users'],
    ['/dashboard/products', 'Products', 'Products'],
  ])('%s names the page "%s" in the tab title', async (path, heading, title) => {
    emptyEverything('admin')
    renderApp(path)

    expect(await screen.findByRole('heading', { name: heading, level: 1 })).toBeInTheDocument()
    expect(document.title).toBe(`${title} · Admin Dashboard`)
  })
})

describe('Table column headers have names', () => {
  it.each([
    ['/dashboard/admins', 'Admins', 'super_admin'],
    ['/dashboard/notifications', 'Notifications', 'admin'],
  ] as const)('%s names every column, including the action column', async (path, heading, role) => {
    emptyEverything(role)
    renderApp(path)

    await screen.findByRole('heading', { name: heading, level: 1 })
    const table = screen.getByRole('table')
    const headers = within(table).getAllByRole('columnheader')

    expect(headers.length).toBeGreaterThan(0)
    for (const header of headers) {
      expect(header.textContent?.trim()).not.toBe('')
    }
    expect(within(table).getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument()
  })
})

describe('Automated accessibility checks on main pages', () => {
  it.each([
    ['/dashboard', 'Overview', 'admin'],
    ['/dashboard/users', 'Users', 'admin'],
    ['/dashboard/products', 'Products', 'admin'],
    ['/dashboard/orders', 'Orders', 'admin'],
    ['/dashboard/notifications', 'Notifications', 'admin'],
    ['/dashboard/admins', 'Admins', 'super_admin'],
    ['/dashboard/settings', 'Settings', 'super_admin'],
    ['/dashboard/profile', 'Profile', 'admin'],
  ] as const)('%s has no detected accessibility problems', async (path, heading, role) => {
    emptyEverything(role)
    renderApp(path)

    await screen.findByRole('heading', { name: heading, level: 1 })
    expect(await accessibilityProblems(document.body, { pageLevel: true })).toEqual([])
  })

  it('the sign-in page has no detected accessibility problems', async () => {
    emptyEverything('admin', { 'GET /auth/me': { status: 401, body: { detail: 'Not signed in' } } })
    renderApp('/login')

    await screen.findByRole('heading', { name: 'Sign in', level: 1 })
    expect(await accessibilityProblems(document.body, { pageLevel: true })).toEqual([])
  })
})
