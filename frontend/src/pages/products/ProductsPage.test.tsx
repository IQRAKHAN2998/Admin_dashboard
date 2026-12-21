import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Product } from '../../features/products/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole, Page } from '../../types/api'

const PRODUCTS: Product[] = [
  { id: 1, name: 'Ceramic mug', description: 'Glazed stoneware', price: '850.00', stock: 2, category: 'Mugs', created_at: '2026-01-05T10:00:00Z' },
  { id: 2, name: 'Linen napkin', description: null, price: '1250.50', stock: 40, category: 'Textiles', created_at: '2026-02-01T10:00:00Z' },
]

const CREATED: Product = {
  id: 3,
  name: 'Brass kettle',
  description: null,
  price: '4500.00',
  stock: 4,
  category: 'Kitchen',
  created_at: '2026-12-16T10:00:00Z',
}

function productsPage(items: Product[], total = items.length): Page<Product> {
  return { items, total, page: 1, page_size: 10 }
}

interface RecordedCall {
  method: string
  path: string
}

/** Signed-in admin whose product list answers with the given page, or fails with 400 when asked. */
function productsServer(role: AdminRole, answer: Page<Product> | 'error' = productsPage(PRODUCTS)) {
  const calls: RecordedCall[] = []
  const posts: unknown[] = []
  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    calls.push({ method, path })

    if (method === 'GET' && path === '/products/categories') return { status: 200, body: ['Mugs', 'Textiles'] }
    if (method === 'GET' && path.startsWith('/products?')) {
      if (answer === 'error') return { status: 400, body: { detail: 'Products unavailable' } }
      return { status: 200, body: answer }
    }
    if (method === 'POST' && path === '/products') {
      posts.push(body)
      return { status: 201, body: CREATED }
    }
    if (method === 'GET' && path === '/products/3') return { status: 200, body: CREATED }
    if (method === 'GET' && path.startsWith('/products/3/sales')) {
      return { status: 200, body: { items: [], total: 0, page: 1, page_size: 10 } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { fetchMock, calls, posts }
}

describe('Products list', () => {
  it('lists products with links, PKR prices, and a low-stock badge', async () => {
    productsServer('admin')
    renderApp('/dashboard/products')

    expect(await screen.findByRole('heading', { name: 'Products' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Ceramic mug' })).toHaveAttribute('href', '/dashboard/products/1')

    const table = screen.getByRole('table')
    expect(within(table).getByText('PKR 850.00')).toBeInTheDocument()
    expect(within(table).getByText('PKR 1,250.50')).toBeInTheDocument()
    expect(within(table).getByText('Low')).toBeInTheDocument()
  })

  it('shows the create action to admins but not to viewers', async () => {
    productsServer('viewer')
    const { unmount } = renderApp('/dashboard/products')
    await screen.findByRole('link', { name: 'Ceramic mug' })
    expect(screen.queryByRole('button', { name: 'New product' })).not.toBeInTheDocument()
    unmount()

    productsServer('admin')
    renderApp('/dashboard/products')
    expect(await screen.findByRole('button', { name: 'New product' })).toBeInTheDocument()
  })

  it('creates a product from the dialog and opens its detail page', async () => {
    const { posts } = productsServer('admin')
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/products')

    await user.click(await screen.findByRole('button', { name: 'New product' }))
    const dialog = await screen.findByRole('dialog', { name: 'New product' })
    await user.type(within(dialog).getByLabelText('Name'), 'Brass kettle')
    await user.type(within(dialog).getByLabelText('Category'), 'Kitchen')
    await user.type(within(dialog).getByLabelText('Price (PKR)'), '4500')
    await user.clear(within(dialog).getByLabelText('Stock'))
    await user.type(within(dialog).getByLabelText('Stock'), '4')
    await user.click(within(dialog).getByRole('button', { name: 'Create product' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/products/3'))
    expect(posts[0]).toEqual({ name: 'Brass kettle', category: 'Kitchen', price: '4500', stock: 4, description: null })
  })

  it('filters by category', async () => {
    const { calls } = productsServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products')
    await screen.findByRole('link', { name: 'Ceramic mug' })

    await user.selectOptions(screen.getByLabelText('Category'), 'Mugs')

    await waitFor(() => expect(calls.some((call) => call.path.includes('category=Mugs'))).toBe(true))
  })

  it('filters to low stock only', async () => {
    const { calls } = productsServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products')
    await screen.findByRole('link', { name: 'Ceramic mug' })

    await user.selectOptions(screen.getByLabelText('Stock'), 'low')

    await waitFor(() => expect(calls.some((call) => call.path.includes('low_stock=true'))).toBe(true))
  })

  it('searches by name', async () => {
    const { calls } = productsServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/products')
    await screen.findByRole('link', { name: 'Ceramic mug' })

    await user.type(screen.getByRole('searchbox', { name: 'Search by name' }), 'mug')

    await waitFor(() => expect(calls.some((call) => call.path.includes('search=mug'))).toBe(true))
  })

  it('shows an empty state when no product matches', async () => {
    productsServer('admin', productsPage([]))
    renderApp('/dashboard/products')

    expect(await screen.findByText('No products found')).toBeInTheDocument()
  })

  it('shows the server message when products cannot be loaded', async () => {
    productsServer('admin', 'error')
    renderApp('/dashboard/products')

    expect(await screen.findByRole('alert')).toHaveTextContent('Products unavailable')
  })
})
