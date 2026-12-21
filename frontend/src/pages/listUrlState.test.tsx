import { cloneElement, type ReactElement } from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AnalyticsReport } from '../features/analytics/types'
import { defaultRange, karachiToday } from '../features/analytics/period'
import type { User } from '../features/users/types'
import { adminFixture, healthy, mockApi } from '../test/mockApi'
import { renderApp } from '../test/renderApp'

// jsdom has no layout, so the responsive wrapper would draw nothing. Give charts a fixed size instead.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>()
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children, { width: 800, height: 300 }),
  }
})

/**
 * Step 16, Phase 3: the six list pages keep their filters and page in the URL.
 * These tests cover what is shared: reading the address, writing it, Back and Forward, and bad values.
 * Each page's own behavior (rows, actions, permissions) stays in its own test file.
 */

const GRACE: User = {
  id: 7,
  name: 'Grace Hopper',
  email: 'grace@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-05T10:00:00Z',
}

/** Every list answers with no rows but a total of 25, so there are three pages of 10 and the pager is usable. */
const EMPTY_PAGE = { items: [], total: 25, page: 1, page_size: 10 }
const LIST_PATH = /^\/(products|orders|admins|notifications)\?/

const REPORT: AnalyticsReport = {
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

/** Signed-in super admin (the only role that can open every page here). Every list request is recorded. */
function server() {
  const requests: string[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('super_admin') }
    if (method === 'GET' && path === '/notifications/unread-count') return { status: 200, body: { unread: 0 } }
    if (method === 'GET' && path === '/products/categories') return { status: 200, body: ['Mugs', 'Textiles'] }
    if (method === 'GET' && path === '/users/7') return { status: 200, body: GRACE }
    if (method === 'GET' && path.startsWith('/users?')) {
      requests.push(path)
      return { status: 200, body: { ...EMPTY_PAGE, items: [GRACE] } }
    }
    if (method === 'GET' && path.startsWith('/analytics/report')) {
      requests.push(path)
      return { status: 200, body: REPORT }
    }
    if (method === 'GET' && LIST_PATH.test(path)) {
      requests.push(path)
      return { status: 200, body: EMPTY_PAGE }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

/** The most recent request whose path starts with the prefix. */
function lastRequest(requests: string[], prefix: string): string | undefined {
  return [...requests].reverse().find((path) => path.startsWith(prefix))
}

async function goBack(router: ReturnType<typeof renderApp>['router']) {
  await act(async () => {
    await router.navigate(-1)
  })
}

async function goForward(router: ReturnType<typeof renderApp>['router']) {
  await act(async () => {
    await router.navigate(1)
  })
}

describe('Users list address', () => {
  it('opens with the search, status, and page from the address', async () => {
    const { requests } = server()
    renderApp('/dashboard/users?q=ada&status=blocked&page=2')

    await waitFor(() =>
      expect(lastRequest(requests, '/users?')).toBe('/users?page=2&page_size=10&search=ada&status=blocked'),
    )
    expect(screen.getByRole('searchbox', { name: 'Search by name or email' })).toHaveValue('ada')
    expect(screen.getByLabelText('Status')).toHaveValue('blocked')
    expect(await screen.findByText('Page 2 of 3 · 25 total')).toBeInTheDocument()
  })

  it('writes a changed filter to the address and returns to page 1', async () => {
    const { requests } = server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users?page=2')
    await screen.findByText('Page 2 of 3 · 25 total')

    await user.selectOptions(screen.getByLabelText('Status'), 'active')

    await waitFor(() => expect(router.state.location.search).toBe('?status=active'))
    expect(router.state.historyAction).toBe('PUSH')
    await waitFor(() => expect(lastRequest(requests, '/users?')).toBe('/users?page=1&page_size=10&status=active'))
  })

  it('writes the page to the address when the pager is used', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users')
    await screen.findByText('Page 1 of 3 · 25 total')

    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(router.state.location.search).toBe('?page=2'))
    expect(await screen.findByText('Page 2 of 3 · 25 total')).toBeInTheDocument()
  })

  it('writes typed search to the address, replacing the history entry and returning to page 1', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users?page=2')
    await screen.findByText('Page 2 of 3 · 25 total')
    const box = screen.getByRole('searchbox', { name: 'Search by name or email' })

    await user.type(box, 'ada')

    await waitFor(() => expect(router.state.location.search).toBe('?q=ada'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(box).toHaveValue('ada')
  })

  it('steps through filter and page changes with Back and Forward', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users')
    await screen.findByText('Page 1 of 3 · 25 total')

    await user.selectOptions(screen.getByLabelText('Status'), 'blocked')
    await waitFor(() => expect(router.state.location.search).toBe('?status=blocked'))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(router.state.location.search).toBe('?status=blocked&page=2'))
    expect(await screen.findByText('Page 2 of 3 · 25 total')).toBeInTheDocument()

    await goBack(router)
    expect(router.state.location.search).toBe('?status=blocked')
    expect(await screen.findByText('Page 1 of 3 · 25 total')).toBeInTheDocument()
    expect(screen.getByLabelText('Status')).toHaveValue('blocked')

    await goBack(router)
    expect(router.state.location.search).toBe('')
    expect(screen.getByLabelText('Status')).toHaveValue('all')

    await goForward(router)
    expect(router.state.location.search).toBe('?status=blocked')
    expect(screen.getByLabelText('Status')).toHaveValue('blocked')
  })

  it('shows the same filters again after leaving the page and coming back', async () => {
    server()
    const { router } = renderApp('/dashboard/users?status=blocked&page=2')
    await screen.findByText('Page 2 of 3 · 25 total')

    await act(async () => {
      await router.navigate('/dashboard/products')
    })
    await screen.findByRole('heading', { name: 'Products' })
    await goBack(router)

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument()
    expect(screen.getByLabelText('Status')).toHaveValue('blocked')
    expect(await screen.findByText('Page 2 of 3 · 25 total')).toBeInTheDocument()
  })

  it('ignores values it does not recognise', async () => {
    const { requests } = server()
    renderApp('/dashboard/users?status=bogus&page=abc&q=')

    await waitFor(() => expect(lastRequest(requests, '/users?')).toBe('/users?page=1&page_size=10'))
    expect(screen.getByLabelText('Status')).toHaveValue('all')
    expect(await screen.findByText('Page 1 of 3 · 25 total')).toBeInTheDocument()
  })

  it('moves a page past the end back to the last page without adding a history entry', async () => {
    server()
    const { router } = renderApp('/dashboard/users?page=99')

    await waitFor(() => expect(router.state.location.search).toBe('?page=3'))
    expect(router.state.historyAction).toBe('REPLACE')
    expect(await screen.findByText('Page 3 of 3 · 25 total')).toBeInTheDocument()
  })

  it('empties the search box when the address changes to the plain page', async () => {
    server()
    const { router } = renderApp('/dashboard/users?q=ada')
    // The session check runs first and shows a spinner, so wait for the page before looking for the box.
    const box = await screen.findByRole('searchbox', { name: 'Search by name or email' })
    expect(box).toHaveValue('ada')

    await act(async () => {
      await router.navigate('/dashboard/users')
    })

    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Search by name or email' })).toHaveValue(''))
  })
})

describe('Products list address', () => {
  it('opens with the search, category, stock filter, and page from the address', async () => {
    const { requests } = server()
    renderApp('/dashboard/products?q=mug&category=Mugs&stock=low&page=2')

    await waitFor(() =>
      expect(lastRequest(requests, '/products?')).toBe(
        '/products?page=2&page_size=10&search=mug&category=Mugs&low_stock=true',
      ),
    )
    expect(screen.getByRole('searchbox', { name: 'Search by name' })).toHaveValue('mug')
    expect(screen.getByLabelText('Stock')).toHaveValue('low')
    await waitFor(() => expect(screen.getByLabelText('Category')).toHaveValue('Mugs'))
  })

  it('writes the category and stock filter to the address and removes them when cleared', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/products')
    await screen.findByText('Page 1 of 3 · 25 total')
    await screen.findByRole('option', { name: 'Textiles' })

    await user.selectOptions(screen.getByLabelText('Category'), 'Textiles')
    await waitFor(() => expect(router.state.location.search).toBe('?category=Textiles'))

    await user.selectOptions(screen.getByLabelText('Stock'), 'low')
    await waitFor(() => expect(router.state.location.search).toBe('?category=Textiles&stock=low'))

    await user.selectOptions(screen.getByLabelText('Category'), 'All categories')
    await user.selectOptions(screen.getByLabelText('Stock'), 'All stock levels')
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('ignores an unknown stock filter', async () => {
    const { requests } = server()
    renderApp('/dashboard/products?stock=everything')

    await waitFor(() => expect(lastRequest(requests, '/products?')).toBe('/products?page=1&page_size=10'))
    expect(screen.getByLabelText('Stock')).toHaveValue('all')
  })

  it('writes typed search to the address, replacing the history entry', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/products')
    await screen.findByText('Page 1 of 3 · 25 total')

    await user.type(screen.getByRole('searchbox', { name: 'Search by name' }), 'mug')

    await waitFor(() => expect(router.state.location.search).toBe('?q=mug'))
    expect(router.state.historyAction).toBe('REPLACE')
  })
})

describe('Orders list address', () => {
  it('opens with every filter and the page from the address, and shows the chosen customer by name', async () => {
    const { requests } = server()
    renderApp('/dashboard/orders?status=paid&customer=7&created_from=2026-12-01&created_to=2026-12-10&page=2')

    await waitFor(() =>
      expect(lastRequest(requests, '/orders?')).toBe(
        '/orders?page=2&page_size=10&status=paid&user_id=7&created_from=2026-12-01&created_to=2026-12-10',
      ),
    )
    expect(screen.getByLabelText('Status')).toHaveValue('paid')
    expect(screen.getByLabelText('Created from')).toHaveValue('2026-12-01')
    expect(screen.getByLabelText('Created to')).toHaveValue('2026-12-10')
    expect(await screen.findByText('Grace Hopper')).toBeInTheDocument()
  })

  it('writes the customer to the address when one is picked, and removes it on Clear', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/orders?page=2')
    await screen.findByText('Page 2 of 3 · 25 total')

    await user.click(await screen.findByRole('button', { name: /Grace Hopper/ }))

    await waitFor(() => expect(router.state.location.search).toBe('?customer=7'))
    expect(screen.getByText('Grace Hopper')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('writes the dates to the address', async () => {
    server()
    const { router } = renderApp('/dashboard/orders')
    await screen.findByText('Page 1 of 3 · 25 total')

    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '2026-12-01' } })
    await waitFor(() => expect(router.state.location.search).toBe('?created_from=2026-12-01'))
    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-10' } })
    await waitFor(() => expect(router.state.location.search).toBe('?created_from=2026-12-01&created_to=2026-12-10'))

    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '' } })
    await waitFor(() => expect(router.state.location.search).toBe('?created_to=2026-12-10'))
  })

  it('ignores dates that are not real dates', async () => {
    const { requests } = server()
    renderApp('/dashboard/orders?created_from=garbage&created_to=2026-02-30&customer=abc&status=bogus')

    await waitFor(() => expect(lastRequest(requests, '/orders?')).toBe('/orders?page=1&page_size=10'))
    expect(screen.getByLabelText('Created from')).toHaveValue('')
    expect(screen.getByLabelText('Created to')).toHaveValue('')
  })

  it('explains a reversed range from the address and sends no request for it', async () => {
    const { requests } = server()
    renderApp('/dashboard/orders?created_from=2026-12-10&created_to=2026-12-01')

    expect(await screen.findByText('The end date must be on or after the start date.')).toBeInTheDocument()
    expect(requests.some((path) => path.startsWith('/orders?'))).toBe(false)
  })

  it('returns to page 1 when a filter changes and brings the page back with Back', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/orders?page=3')
    await screen.findByText('Page 3 of 3 · 25 total')

    await user.selectOptions(screen.getByLabelText('Status'), 'shipped')
    await waitFor(() => expect(router.state.location.search).toBe('?status=shipped'))

    await goBack(router)
    expect(router.state.location.search).toBe('?page=3')
    expect(await screen.findByText('Page 3 of 3 · 25 total')).toBeInTheDocument()
    expect(screen.getByLabelText('Status')).toHaveValue('all')
  })
})

describe('Admins list address', () => {
  it('opens with the search, role, status, and page from the address', async () => {
    const { requests } = server()
    renderApp('/dashboard/admins?q=cal&role=viewer&active=inactive&page=2')

    await waitFor(() =>
      expect(lastRequest(requests, '/admins?')).toBe('/admins?page=2&page_size=10&search=cal&role=viewer&is_active=false'),
    )
    expect(screen.getByLabelText('Search')).toHaveValue('cal')
    expect(screen.getByLabelText('Role')).toHaveValue('viewer')
    expect(screen.getByLabelText('Status')).toHaveValue('inactive')
  })

  it('writes role and status to the address and returns to page 1', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/admins?page=2')
    await screen.findByText('Page 2 of 3 · 25 total')

    await user.selectOptions(screen.getByLabelText('Role'), 'admin')
    await waitFor(() => expect(router.state.location.search).toBe('?role=admin'))

    await user.selectOptions(screen.getByLabelText('Status'), 'active')
    await waitFor(() => expect(router.state.location.search).toBe('?role=admin&active=active'))
  })

  it('ignores an unknown role and writes typed search to the address', async () => {
    const { requests } = server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/admins?role=owner')
    await waitFor(() => expect(lastRequest(requests, '/admins?')).toBe('/admins?page=1&page_size=10'))
    expect(screen.getByLabelText('Role')).toHaveValue('all')

    await user.type(screen.getByLabelText('Search'), 'bob')

    await waitFor(() => expect(router.state.location.search).toBe('?role=owner&q=bob'))
  })

  it('moves a page past the end back to the last page', async () => {
    server()
    const { router } = renderApp('/dashboard/admins?page=40')

    await waitFor(() => expect(router.state.location.search).toBe('?page=3'))
  })
})

describe('Notifications list address', () => {
  it('opens with the type, read filter, and page from the address', async () => {
    const { requests } = server()
    renderApp('/dashboard/notifications?type=low_stock&read=unread&page=2')

    await waitFor(() =>
      expect(lastRequest(requests, '/notifications?')).toBe(
        '/notifications?page=2&page_size=10&type=low_stock&is_read=false',
      ),
    )
    expect(screen.getByLabelText('Type')).toHaveValue('low_stock')
    expect(screen.getByLabelText('Show')).toHaveValue('unread')
  })

  it('writes the filters to the address and returns to page 1', async () => {
    server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/notifications?page=2')
    await screen.findByText('Page 2 of 3 · 25 total')

    await user.selectOptions(screen.getByLabelText('Type'), 'failed_payment')
    await waitFor(() => expect(router.state.location.search).toBe('?type=failed_payment'))

    await user.selectOptions(screen.getByLabelText('Show'), 'unread')
    await waitFor(() => expect(router.state.location.search).toBe('?type=failed_payment&read=unread'))

    await user.selectOptions(screen.getByLabelText('Show'), 'all')
    await waitFor(() => expect(router.state.location.search).toBe('?type=failed_payment'))
  })

  it('ignores an unknown type', async () => {
    const { requests } = server()
    renderApp('/dashboard/notifications?type=bogus&read=maybe')

    await waitFor(() => expect(lastRequest(requests, '/notifications?')).toBe('/notifications?page=1&page_size=10'))
    expect(screen.getByLabelText('Type')).toHaveValue('all')
    expect(screen.getByLabelText('Show')).toHaveValue('all')
  })
})

describe('Analytics address', () => {
  it('opens with the range and grouping from the address', async () => {
    const { requests } = server()
    renderApp('/dashboard/analytics?from=2026-12-01&to=2026-12-10&grouping=month')

    await waitFor(() =>
      expect(lastRequest(requests, '/analytics/report')).toBe(
        '/analytics/report?date_from=2026-12-01&date_to=2026-12-10&grouping=month',
      ),
    )
    expect(screen.getByLabelText('Start date')).toHaveValue('2026-12-01')
    expect(screen.getByLabelText('End date')).toHaveValue('2026-12-10')
    expect(screen.getByLabelText('Group by')).toHaveValue('month')
  })

  it('keeps the plain address clean and writes only what differs from the default', async () => {
    const { requests } = server()
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/analytics')
    await waitFor(() => expect(requests.length).toBeGreaterThan(0))
    expect(router.state.location.search).toBe('')

    await user.selectOptions(screen.getByLabelText('Group by'), 'month')
    await waitFor(() => expect(router.state.location.search).toBe('?grouping=month'))

    await user.selectOptions(screen.getByLabelText('Group by'), 'day')
    await waitFor(() => expect(router.state.location.search).toBe(''))
  })

  it('writes a chosen date to the address and brings the earlier range back with Back', async () => {
    const { requests } = server()
    const { router } = renderApp('/dashboard/analytics')
    await waitFor(() => expect(requests.length).toBeGreaterThan(0))

    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-12-01' } })
    await waitFor(() => expect(router.state.location.search).toBe('?from=2026-12-01'))

    await goBack(router)
    expect(router.state.location.search).toBe('')
    expect(screen.getByLabelText('Start date')).not.toHaveValue('2026-12-01')
  })

  it('uses the default range for a date that is not a real date', async () => {
    const { requests } = server()
    renderApp('/dashboard/analytics?from=garbage&to=2026-02-30')

    const expected = defaultRange(karachiToday())
    await waitFor(() =>
      expect(lastRequest(requests, '/analytics/report')).toBe(
        `/analytics/report?date_from=${expected.dateFrom}&date_to=${expected.dateTo}&grouping=day`,
      ),
    )
  })

  it('treats an empty date in the address as a cleared field and sends no request', async () => {
    const { requests } = server()
    renderApp('/dashboard/analytics?from=')

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a start date.')
    expect(screen.getByLabelText('Start date')).toHaveValue('')
    expect(requests).toHaveLength(0)
  })

  it('ignores an unknown grouping', async () => {
    const { requests } = server()
    renderApp('/dashboard/analytics?grouping=yearly')

    await waitFor(() => expect(requests.length).toBeGreaterThan(0))
    expect(lastRequest(requests, '/analytics/report')).toContain('grouping=day')
    expect(screen.getByLabelText('Group by')).toHaveValue('day')
  })
})
