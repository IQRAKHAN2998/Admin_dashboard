import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { adminFixture, healthy, mockApi, type ApiResult } from '../test/mockApi'
import { renderApp } from '../test/renderApp'

/**
 * Regression tests: after a customer or product is deleted, keyboard focus must land on a real control
 * on the list page (the first row's name link, or the Add button when the list is empty), not on the page body.
 */

const SETTINGS = { display_timezone: 'Asia/Karachi', default_currency: 'PKR', low_stock_threshold: 5 }
const EMPTY_PAGE = { items: [], total: 0, page: 1, page_size: 10 }

const CUSTOMER = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-05T10:00:00Z',
}

const OTHER_CUSTOMER = { ...CUSTOMER, id: 2, name: 'Grace Hopper', email: 'grace@example.com' }

const PRODUCT = {
  id: 1,
  name: 'Ceramic mug',
  category: 'Kitchen',
  price: '1250.00',
  stock: 12,
  description: null,
  created_at: '2026-01-05T10:00:00Z',
  updated_at: '2026-01-05T10:00:00Z',
}

const OTHER_PRODUCT = { ...PRODUCT, id: 2, name: 'Steel bottle' }

/** Answers every page's requests. `listAfterDelete` is what the list shows once the record is gone. */
function deleteScenario(
  kind: 'customer' | 'product',
  listAfterDelete: { items: unknown[]; total: number },
): ReturnType<typeof mockApi> {
  return mockApi(({ method, path }): ApiResult => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') {
      return { status: 200, body: { ...adminFixture('super_admin'), display_timezone: 'Asia/Karachi' } }
    }
    if (method === 'GET' && path === '/settings') return { status: 200, body: SETTINGS }
    if (method === 'GET' && path === '/notifications/unread-count') return { status: 200, body: { unread: 0 } }
    if (method === 'GET' && path === '/products/categories') return { status: 200, body: [] }

    if (kind === 'customer') {
      if (method === 'GET' && path === '/users/1') return { status: 200, body: CUSTOMER }
      if (method === 'GET' && path.startsWith('/users/1/orders')) return { status: 200, body: EMPTY_PAGE }
      if (method === 'DELETE' && path === '/users/1') return { status: 204 }
      if (method === 'GET' && path.startsWith('/users?')) {
        return { status: 200, body: { ...listAfterDelete, page: 1, page_size: 10 } }
      }
    }

    if (kind === 'product') {
      if (method === 'GET' && path === '/products/1') return { status: 200, body: PRODUCT }
      if (method === 'GET' && path.startsWith('/products/1/sales')) return { status: 200, body: EMPTY_PAGE }
      if (method === 'DELETE' && path === '/products/1') return { status: 204 }
      if (method === 'GET' && path.startsWith('/products?')) {
        return { status: 200, body: { ...listAfterDelete, page: 1, page_size: 10 } }
      }
    }

    return { status: 404, body: { detail: 'Not found' } }
  })
}

describe('Focus after deleting a customer', () => {
  it('moves focus to the first remaining customer row', async () => {
    deleteScenario('customer', { items: [OTHER_CUSTOMER], total: 1 })
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Delete customer' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Grace Hopper' })).toHaveFocus()
  })

  it('moves focus to New customer when no customers remain', async () => {
    deleteScenario('customer', { items: [], total: 0 })
    const user = userEvent.setup()
    renderApp('/dashboard/users/1')

    await user.click(await screen.findByRole('button', { name: 'Delete customer' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('heading', { name: 'Users', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'New customer' })).toHaveFocus()
  })
})

describe('Focus after deleting a product', () => {
  it('moves focus to the first remaining product row', async () => {
    deleteScenario('product', { items: [OTHER_PRODUCT], total: 1 })
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Delete product' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('heading', { name: 'Products', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Steel bottle' })).toHaveFocus()
  })

  it('moves focus to New product when no products remain', async () => {
    deleteScenario('product', { items: [], total: 0 })
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Delete product' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(await screen.findByRole('heading', { name: 'Products', level: 1 })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'New product' })).toHaveFocus()
  })
})
