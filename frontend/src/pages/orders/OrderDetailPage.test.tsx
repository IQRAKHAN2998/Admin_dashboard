import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Order, Transaction } from '../../features/orders/types'
import type { User } from '../../features/users/types'
import type { Product } from '../../features/products/types'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import { createTestQueryClient } from '../../test/renderWithQuery'
import type { AdminRole } from '../../types/api'

/** Total 25.00, succeeded 5.00, so the balance due is 20.00. Pending 10.00 leaves 10.00 still payable. */
const ORDER: Order = {
  id: 5,
  user_id: 7,
  customer_name: 'Ada Lovelace',
  total_amount: '25.00',
  paid_amount: '5.00',
  balance_due: '20.00',
  status: 'paid',
  allowed_transitions: ['shipped', 'cancelled'],
  created_at: '2026-12-15T10:00:00Z',
  items: [{ id: 1, order_id: 5, product_id: 3, quantity: 2, unit_price: '12.50', subtotal: '25.00' }],
}

const TRANSACTIONS: Transaction[] = [
  { id: 1, order_id: 5, amount: '5.00', payment_method: 'cash', status: 'succeeded', created_at: '2026-12-15T11:00:00Z' },
  { id: 2, order_id: 5, amount: '10.00', payment_method: 'card', status: 'pending', created_at: '2026-12-15T12:00:00Z' },
  { id: 3, order_id: 5, amount: '3.00', payment_method: 'wallet', status: 'failed', created_at: '2026-12-15T13:00:00Z' },
]

const CUSTOMER: User = {
  id: 7,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
}

const PRODUCT: Product = {
  id: 3,
  name: 'Widget',
  description: null,
  price: '12.50',
  stock: 10,
  category: 'Tools',
  created_at: '2026-01-01T00:00:00Z',
}

function orderServer(
  role: AdminRole,
  transactions: ApiResult = { status: 200, body: TRANSACTIONS },
  product: ApiResult = { status: 200, body: PRODUCT },
) {
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'GET' && path === '/orders/5') return { status: 200, body: ORDER }
    if (method === 'GET' && path === '/orders/5/transactions') return transactions
    if (method === 'GET' && path === '/users/7') return { status: 200, body: CUSTOMER }
    if (method === 'GET' && path === '/products/3') return product
    return { status: 404, body: { detail: 'Not found' } }
  })
}

/** The Field block (label, value, and hint) for a payment figure. */
function fieldBlock(label: string): HTMLElement {
  return screen.getByText(label).parentElement as HTMLElement
}

describe('Order payment amounts', () => {
  it('shows balance due from succeeded payments only, pending separately, and the amount still payable', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    await screen.findByRole('heading', { name: 'Order #5' })
    await waitFor(() => expect(fieldBlock('Pending payments')).toHaveTextContent('PKR 10.00'))

    expect(fieldBlock('Balance due (succeeded only)')).toHaveTextContent('PKR 20.00')
    expect(fieldBlock('Amount still payable')).toHaveTextContent('PKR 10.00')
  })

  it('lists every payment in the history, including failed ones', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    const history = await screen.findByRole('table', { name: 'Payment history' })
    // One header row plus one row per payment.
    expect(within(history).getAllByRole('row')).toHaveLength(4)
    expect(within(history).getByText('Failed')).toBeInTheDocument()
    expect(within(history).getByText('PKR 3.00')).toBeInTheDocument()
  })

  it('shows Unavailable, not Loading, when the payments list fails', async () => {
    orderServer('admin', { status: 500, body: { detail: 'Payments service is down' } })
    renderApp('/dashboard/orders/5', createTestQueryClient())

    expect(await screen.findByRole('alert')).toHaveTextContent('Payments service is down')
    await waitFor(() => expect(fieldBlock('Pending payments')).toHaveTextContent('Unavailable'))
    expect(fieldBlock('Amount still payable')).toHaveTextContent('Unavailable')
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
    // The succeeded-only balance comes from the order itself, so it still shows.
    expect(fieldBlock('Balance due (succeeded only)')).toHaveTextContent('PKR 20.00')
  })

  it('does not offer payment recording while the payments list is unavailable', async () => {
    orderServer('admin', { status: 500, body: { detail: 'Payments service is down' } })
    renderApp('/dashboard/orders/5', createTestQueryClient())

    await screen.findByRole('alert')
    expect(screen.queryByRole('form', { name: 'Record payment' })).not.toBeInTheDocument()
  })
})

describe('Order detail controls', () => {
  it('offers only the status changes the backend allows', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    expect(await screen.findByRole('button', { name: 'Mark as shipped' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument()
  })

  it('shows the record payment form to admins', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    expect(await screen.findByRole('form', { name: 'Record payment' })).toBeInTheDocument()
  })

  it('hides every change control from viewers', async () => {
    orderServer('viewer')
    renderApp('/dashboard/orders/5')

    await screen.findByRole('heading', { name: 'Order #5' })
    await waitFor(() => expect(fieldBlock('Pending payments')).toHaveTextContent('PKR 10.00'))
    expect(screen.queryByRole('form', { name: 'Record payment' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as shipped' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel order' })).not.toBeInTheDocument()
  })
})

describe('Order item products', () => {
  it('shows each product name as a link to its product detail page', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    const items = await screen.findByRole('table', { name: 'Order items' })
    const link = await within(items).findByRole('link', { name: 'Widget' })
    expect(link).toHaveAttribute('href', '/dashboard/products/3')
    expect(within(items).queryByText('Product #3')).not.toBeInTheDocument()
  })

  it('keeps quantity, unit price, and line subtotal next to the product name', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    const items = await screen.findByRole('table', { name: 'Order items' })
    await within(items).findByRole('link', { name: 'Widget' })
    const row = within(items).getByRole('link', { name: 'Widget' }).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('2')
    expect(row).toHaveTextContent('PKR 12.50')
    expect(row).toHaveTextContent('PKR 25.00')
  })

  it('falls back to the product ID, still linked, when the product cannot be loaded', async () => {
    orderServer('admin', undefined, { status: 404, body: { detail: 'That item could not be found.' } })
    renderApp('/dashboard/orders/5', createTestQueryClient())

    const items = await screen.findByRole('table', { name: 'Order items' })
    const link = await within(items).findByRole('link', { name: 'Product #3' })
    expect(link).toHaveAttribute('href', '/dashboard/products/3')
  })
})

describe('Order detail layout', () => {
  it('places sections in the agreed order, with the Customer and Items row first', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    await screen.findByRole('heading', { name: 'Record payment' })
    const titles = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)
    expect(titles).toEqual(['Customer', 'Items', 'Payment history', 'Payments', 'Status', 'Record payment'])
  })

  it('uses a two-column grid on desktop and one column on small screens', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/5')

    await screen.findByRole('heading', { name: 'Record payment' })
    const grid = screen.getByRole('heading', { name: 'Customer' }).closest('section')?.parentElement
    expect(grid).toHaveClass('grid', 'grid-cols-1', 'lg:grid-cols-2')
  })

  it('explains in the Record payment slot why viewers cannot record payments', async () => {
    orderServer('viewer')
    renderApp('/dashboard/orders/5')

    await screen.findByRole('heading', { name: 'Record payment' })
    expect(screen.getByText('Only admins can record payments.')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Record payment' })).not.toBeInTheDocument()
  })
})

describe('Order not found', () => {
  it('shows a not-found message for an id that is not a number', async () => {
    orderServer('admin')
    renderApp('/dashboard/orders/abc')

    expect(await screen.findByText('Order not found')).toBeInTheDocument()
  })
})
