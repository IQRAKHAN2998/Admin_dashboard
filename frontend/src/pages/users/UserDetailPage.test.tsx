import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { CustomerOrder, User } from '../../features/users/types'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole, Page } from '../../types/api'

const ADA: User = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-05T10:00:00Z',
}

const ORDERS: Page<CustomerOrder> = {
  items: [
    {
      id: 101,
      user_id: 1,
      total_amount: '125.50',
      status: 'paid',
      created_at: '2026-12-15T10:00:00Z',
      items: [{ id: 1, order_id: 101, product_id: 7, quantity: 2, unit_price: '62.75', subtotal: '125.50' }],
    },
  ],
  total: 1,
  page: 1,
  page_size: 10,
}

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

interface CustomerServerOptions {
  user?: ApiResult
  orders?: Page<CustomerOrder>
  remove?: ApiResult
}

/** Signed-in admin with customer 1. Every request after sign-in is recorded for assertions. */
function customerServer(role: AdminRole, options: CustomerServerOptions = {}) {
  const calls: RecordedCall[] = []
  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    calls.push({ method, path, body })

    if (method === 'GET' && path === '/users/1') return options.user ?? { status: 200, body: ADA }
    if (method === 'GET' && path.startsWith('/users/1/orders')) {
      return { status: 200, body: options.orders ?? ORDERS }
    }
    if (method === 'PATCH' && path === '/users/1') {
      return { status: 200, body: { ...ADA, ...(body as Partial<User>) } }
    }
    if (method === 'DELETE' && path === '/users/1') return options.remove ?? { status: 204 }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { fetchMock, calls }
}

describe('Customer profile and order history', () => {
  it('shows the profile and the customer order history', async () => {
    customerServer('admin')
    renderApp('/dashboard/users/1')

    expect(await screen.findByRole('heading', { name: 'Ada Lovelace' })).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(await screen.findByText('#101')).toBeInTheDocument()
    expect(screen.getByText('PKR 125.50')).toBeInTheDocument()
  })

  it('lets viewers read the profile and orders without any change actions', async () => {
    customerServer('viewer')
    renderApp('/dashboard/users/1')

    await screen.findByRole('heading', { name: 'Ada Lovelace' })
    expect(await screen.findByText('#101')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Block customer' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete customer' })).not.toBeInTheDocument()
  })

  it('pages through order history with the server', async () => {
    const { calls } = customerServer('admin', { orders: { ...ORDERS, total: 25 } })
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')
    await screen.findByText('#101')

    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(calls.some((call) => call.path.includes('page=2'))).toBe(true))
  })

  it('shows a not-found message for an unknown customer', async () => {
    customerServer('admin', { user: { status: 404, body: { detail: 'User not found' } } })
    renderApp('/dashboard/users/999')

    expect(await screen.findByRole('alert')).toHaveTextContent('This customer could not be found.')
  })

  it('shows a not-found message for an id that is not a number', async () => {
    customerServer('admin')
    renderApp('/dashboard/users/abc')

    expect(await screen.findByText('This customer could not be found.')).toBeInTheDocument()
  })
})

describe('Block and unblock', () => {
  it('blocks an active customer and then offers to unblock', async () => {
    const { calls } = customerServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Block customer' }))

    await waitFor(() => expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ status: 'blocked' }))
    expect(await screen.findByRole('button', { name: 'Unblock customer' })).toBeInTheDocument()
  })

  it('is not offered to viewers', async () => {
    customerServer('viewer')
    renderApp('/dashboard/users/1')

    await screen.findByRole('heading', { name: 'Ada Lovelace' })
    expect(screen.queryByRole('button', { name: /customer$/ })).not.toBeInTheDocument()
  })
})

describe('Editing a customer', () => {
  it('saves changed fields and returns to the read-only profile', async () => {
    const { calls } = customerServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const name = screen.getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Ada King')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual(
        expect.objectContaining({ name: 'Ada King', status: 'active', phone: null }),
      ),
    )
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})

describe('Deleting a customer', () => {
  it('does not offer delete to regular admins', async () => {
    customerServer('admin')
    renderApp('/dashboard/users/1')

    await screen.findByRole('heading', { name: 'Ada Lovelace' })
    expect(screen.queryByRole('button', { name: 'Delete customer' })).not.toBeInTheDocument()
  })

  it('asks for confirmation, then deletes and returns to the list for super admins', async () => {
    const { calls } = customerServer('super_admin')
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Delete customer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete customer?' })
    expect(within(dialog).getByText('Delete Ada Lovelace? This cannot be undone.')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/users'))
    expect(calls.some((call) => call.method === 'DELETE' && call.path === '/users/1')).toBe(true)
  })

  it('explains when the customer has orders and stays on the page', async () => {
    customerServer('super_admin', {
      remove: {
        status: 409,
        body: { detail: 'User has orders and cannot be deleted. Disable the account instead.' },
      },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Delete customer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete customer?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'User has orders and cannot be deleted. Disable the account instead.',
    )
    expect(router.state.location.pathname).toBe('/dashboard/users/1')
  })

  it('closes the dialog without deleting when cancelled', async () => {
    const { calls } = customerServer('super_admin')
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Delete customer' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete customer?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
  })
})
