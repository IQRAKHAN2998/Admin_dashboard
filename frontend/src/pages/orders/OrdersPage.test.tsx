import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Order } from '../../features/orders/types'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole, Page } from '../../types/api'

const ORDER: Order = {
  id: 5,
  user_id: 7,
  customer_name: 'Ada Lovelace',
  total_amount: '1500.00',
  paid_amount: '500.00',
  balance_due: '1000.00',
  status: 'paid',
  allowed_transitions: ['shipped', 'cancelled'],
  created_at: '2026-12-15T10:00:00Z',
  items: [],
}

const EMPTY_CUSTOMERS: ApiResult = { status: 200, body: { items: [], total: 0, page: 1, page_size: 10 } }

/** Signed-in admin with one order. Order-list requests are recorded so filters can be asserted. */
function ordersServer(role: AdminRole, orders: Page<Order> = { items: [ORDER], total: 1, page: 1, page_size: 10 }) {
  const requests: string[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'GET' && path.startsWith('/orders?')) {
      requests.push(path)
      return { status: 200, body: orders }
    }
    if (method === 'GET' && path.startsWith('/users?')) return EMPTY_CUSTOMERS
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

describe('Orders list', () => {
  it('shows status, customer, total, paid amount, and balance due for each order', async () => {
    ordersServer('admin')
    renderApp('/dashboard/orders')

    // The table renders straight away with a loading row, so wait for the order link that only data can provide.
    const table = await screen.findByRole('table')
    expect(await within(table).findByRole('link', { name: '#5' })).toBeInTheDocument()
    expect(within(table).getByRole('link', { name: 'Ada Lovelace' })).toBeInTheDocument()
    expect(within(table).getByText('PKR 1,500.00')).toBeInTheDocument()
    expect(within(table).getByText('PKR 500.00')).toBeInTheDocument()
    expect(within(table).getByText('PKR 1,000.00')).toBeInTheDocument()
  })

  it('sends the chosen status as a server-side filter', async () => {
    const { requests } = ordersServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/orders')
    await screen.findByText('#5')

    await user.selectOptions(screen.getByLabelText('Status'), 'shipped')

    await waitFor(() => expect(requests.some((path) => path.includes('status=shipped'))).toBe(true))
  })

  it('shows the New order action to admins', async () => {
    ordersServer('admin')
    renderApp('/dashboard/orders')

    expect(await screen.findByRole('button', { name: 'New order' })).toBeInTheDocument()
  })

  it('hides the New order action from viewers, who can only read orders', async () => {
    ordersServer('viewer')
    renderApp('/dashboard/orders')

    await screen.findByText('#5')
    expect(screen.queryByRole('button', { name: 'New order' })).not.toBeInTheDocument()
  })

  it('shows an empty state when no orders match', async () => {
    ordersServer('admin', { items: [], total: 0, page: 1, page_size: 10 })
    renderApp('/dashboard/orders')

    expect(await screen.findByText('No orders found')).toBeInTheDocument()
  })
})

describe('Orders list pagination', () => {
  it('requests the next page when Next is clicked', async () => {
    const { requests } = ordersServer('admin', { items: [ORDER], total: 25, page: 1, page_size: 10 })
    const user = userEvent.setup()
    renderApp('/dashboard/orders')

    expect(await screen.findByText('Page 1 of 3 · 25 total')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(requests.some((path) => path.includes('page=2'))).toBe(true))
  })

  it('returns to page 1 when a filter changes', async () => {
    const { requests } = ordersServer('admin', { items: [ORDER], total: 25, page: 1, page_size: 10 })
    const user = userEvent.setup()
    renderApp('/dashboard/orders')

    await screen.findByText('Page 1 of 3 · 25 total')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(requests.some((path) => path.includes('page=2'))).toBe(true))

    await user.selectOptions(screen.getByLabelText('Status'), 'paid')

    await waitFor(() => expect(requests[requests.length - 1]).toContain('status=paid'))
    const lastRequest = requests[requests.length - 1] ?? ''
    expect(lastRequest).toContain('page=1')
  })
})

describe('Orders list date range', () => {
  it('sends a valid date range to the server', async () => {
    const { requests } = ordersServer('admin')
    renderApp('/dashboard/orders')
    await screen.findByText('#5')

    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '2026-12-01' } })
    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-10' } })

    await waitFor(() => expect(requests.some((path) => path.includes('created_to=2026-12-10'))).toBe(true))
    expect(requests.some((path) => path.includes('created_from=2026-12-01'))).toBe(true)
  })

  it('shows a message and sends no request when the end date is before the start date', async () => {
    const { requests } = ordersServer('admin')
    renderApp('/dashboard/orders')
    await screen.findByText('#5')

    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '2026-12-10' } })
    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-01' } })

    expect(await screen.findByText('The end date must be on or after the start date.')).toBeInTheDocument()
    expect(screen.getByText('Choose a valid date range to see orders.')).toBeInTheDocument()
    expect(requests.some((path) => path.includes('created_to=2026-12-01'))).toBe(false)
  })

  it('sends the request again once the range is corrected', async () => {
    const { requests } = ordersServer('admin')
    renderApp('/dashboard/orders')
    await screen.findByText('#5')

    fireEvent.change(screen.getByLabelText('Created from'), { target: { value: '2026-12-10' } })
    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-01' } })
    await screen.findByText('The end date must be on or after the start date.')

    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-20' } })

    await waitFor(() => expect(requests.some((path) => path.includes('created_to=2026-12-20'))).toBe(true))
    expect(await screen.findByText('#5')).toBeInTheDocument()
    expect(screen.queryByText('The end date must be on or after the start date.')).not.toBeInTheDocument()
  })
})
