import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Product, ProductSale } from '../../features/products/types'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole, Page } from '../../types/api'

const MUG: Product = {
  id: 1,
  name: 'Ceramic mug',
  description: 'Glazed stoneware',
  price: '850.00',
  stock: 2,
  category: 'Mugs',
  created_at: '2026-01-05T10:00:00Z',
}

const SALE: ProductSale = {
  order_id: 101,
  order_date: '2026-12-15T10:00:00Z',
  order_status: 'paid',
  customer_name: 'Ada Lovelace',
  quantity: 2,
  unit_price: '850.00',
  subtotal: '1700.00',
}

function salesPage(items: ProductSale[], total = items.length): Page<ProductSale> {
  return { items, total, page: 1, page_size: 10 }
}

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

interface ProductServerOptions {
  product?: ApiResult
  sales?: Page<ProductSale>
  remove?: ApiResult
}

/** Signed-in admin with product 1. Every request after sign-in is recorded for assertions. */
function productServer(role: AdminRole, options: ProductServerOptions = {}) {
  const calls: RecordedCall[] = []
  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    calls.push({ method, path, body })

    if (method === 'GET' && path === '/products/1') return options.product ?? { status: 200, body: MUG }
    if (method === 'GET' && path.startsWith('/products/1/sales')) {
      return { status: 200, body: options.sales ?? salesPage([SALE]) }
    }
    if (method === 'PATCH' && path === '/products/1') {
      return { status: 200, body: { ...MUG, ...(body as Partial<Product>) } }
    }
    if (method === 'DELETE' && path === '/products/1') return options.remove ?? { status: 204 }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { fetchMock, calls }
}

describe('Product profile and sales history', () => {
  it('shows the profile, PKR price, low-stock badge, and sales history with the approved fields', async () => {
    productServer('admin')
    renderApp('/dashboard/products/1')

    expect(await screen.findByRole('heading', { name: 'Ceramic mug' })).toBeInTheDocument()
    expect(screen.getByText('Low stock')).toBeInTheDocument()
    expect(screen.getAllByText('PKR 850.00').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Glazed stoneware')).toBeInTheDocument()

    const sales = await screen.findByRole('table')
    for (const heading of ['Order', 'Order date', 'Customer', 'Status', 'Quantity', 'Unit price', 'Line subtotal']) {
      expect(within(sales).getByRole('columnheader', { name: heading })).toBeInTheDocument()
    }
    expect(within(sales).getByText('#101')).toBeInTheDocument()
    expect(within(sales).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(sales).getByText('PKR 1,700.00')).toBeInTheDocument()
  })

  it('shows an empty sales state for a product that has not sold', async () => {
    productServer('admin', { sales: salesPage([]) })
    renderApp('/dashboard/products/1')

    expect(await screen.findByText('No sales yet')).toBeInTheDocument()
  })

  it('pages through the sales history with the server', async () => {
    const { calls } = productServer('admin', { sales: salesPage([SALE], 25) })
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')
    await screen.findByText('#101')

    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(calls.some((call) => call.path.includes('page=2'))).toBe(true))
  })

  it('shows a not-found message for an unknown product', async () => {
    productServer('admin', { product: { status: 404, body: { detail: 'Product not found' } } })
    renderApp('/dashboard/products/1')

    expect(await screen.findByRole('alert')).toHaveTextContent('This product could not be found.')
  })

  it('shows a not-found message for an id that is not a number', async () => {
    productServer('admin')
    renderApp('/dashboard/products/abc')

    expect(await screen.findByText('This product could not be found.')).toBeInTheDocument()
  })
})

describe('Product permissions', () => {
  it('lets viewers read the product without any change actions', async () => {
    productServer('viewer')
    renderApp('/dashboard/products/1')

    await screen.findByRole('heading', { name: 'Ceramic mug' })
    expect(await screen.findByText('#101')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Update stock' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete product' })).not.toBeInTheDocument()
  })

  it('does not offer delete to regular admins', async () => {
    productServer('admin')
    renderApp('/dashboard/products/1')

    await screen.findByRole('heading', { name: 'Ceramic mug' })
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete product' })).not.toBeInTheDocument()
  })
})

describe('Stock control', () => {
  it('updates stock with a PATCH that sends only the stock value', async () => {
    const { calls } = productServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')
    await screen.findByRole('heading', { name: 'Ceramic mug' })

    const stock = screen.getByLabelText('Units in stock')
    await user.clear(stock)
    await user.type(stock, '9')
    await user.click(screen.getByRole('button', { name: 'Update stock' }))

    await waitFor(() => expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ stock: 9 }))
  })

  it('rejects a stock value that is not a whole number', async () => {
    const { calls } = productServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')
    await screen.findByRole('heading', { name: 'Ceramic mug' })

    const stock = screen.getByLabelText('Units in stock')
    await user.clear(stock)
    await user.type(stock, '1.5')
    await user.click(screen.getByRole('button', { name: 'Update stock' }))

    expect(await screen.findByText('Stock must be a whole number.')).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false)
  })
})

describe('Editing a product', () => {
  it('sends only the changed field and returns to the read-only details', async () => {
    const { calls } = productServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const form = screen.getByRole('form', { name: 'Edit product' })
    const name = within(form).getByLabelText('Name')
    await user.clear(name)
    await user.type(name, 'Ceramic mug deluxe')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ name: 'Ceramic mug deluxe' }),
    )
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })

  it('closes the form without a request when nothing changed', async () => {
    const { calls } = productServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('button', { name: 'Edit' })).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false)
  })
})

describe('Deleting a product', () => {
  it('asks for confirmation, then deletes and returns to the list for super admins', async () => {
    const { calls } = productServer('super_admin')
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Delete product' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete product?' })
    expect(within(dialog).getByText('Delete Ceramic mug? This cannot be undone.')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/products'))
    expect(calls.some((call) => call.method === 'DELETE' && call.path === '/products/1')).toBe(true)
  })

  it('explains when the product appears in orders and stays on the page', async () => {
    productServer('super_admin', {
      remove: { status: 409, body: { detail: 'Product appears in orders and cannot be deleted' } },
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Delete product' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete product?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Product appears in orders and cannot be deleted',
    )
    expect(router.state.location.pathname).toBe('/dashboard/products/1')
  })

  it('closes the dialog without deleting when cancelled', async () => {
    const { calls } = productServer('super_admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products/1')

    await user.click(await screen.findByRole('button', { name: 'Delete product' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete product?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false)
  })
})
