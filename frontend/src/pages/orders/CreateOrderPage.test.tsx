import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Product } from '../../features/products/types'
import type { User } from '../../features/users/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'

const CUSTOMER: User = {
  id: 7,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
}

const WIDGET: Product = {
  id: 3,
  name: 'Widget',
  description: null,
  price: '12.50',
  stock: 10,
  category: 'Tools',
  created_at: '2026-01-01T00:00:00Z',
}

const GADGET: Product = {
  id: 4,
  name: 'Gadget',
  description: null,
  price: '100.00',
  stock: 2,
  category: 'Tools',
  created_at: '2026-01-01T00:00:00Z',
}

/** Price and stock for each product, matching what the preview endpoint would return. */
const STOCK_BY_ID: Record<number, { name: string; price: string; stock: number }> = {
  3: { name: 'Widget', price: '12.50', stock: 10 },
  4: { name: 'Gadget', price: '100.00', stock: 2 },
}

interface PreviewRequest {
  items: { product_id: number; quantity: number }[]
}

/** Builds the same answer POST /orders/preview gives, without reserving anything. */
function buildPreview(body: unknown) {
  const { items } = body as PreviewRequest
  const lines = items.map((item) => {
    const product = STOCK_BY_ID[item.product_id]
    if (!product) throw new Error(`Unknown product ${item.product_id}`)
    const subtotal = (Number(product.price) * item.quantity).toFixed(2)
    return {
      product_id: item.product_id,
      product_name: product.name,
      quantity: item.quantity,
      unit_price: product.price,
      subtotal,
      stock_available: product.stock,
      sufficient_stock: product.stock >= item.quantity,
    }
  })
  const warnings = lines
    .filter((line) => !line.sufficient_stock)
    .map((line) => `Only ${line.stock_available} unit(s) of ${line.product_name} in stock; ${line.quantity} requested.`)
  const total = lines.reduce((sum, line) => sum + Number(line.subtotal), 0).toFixed(2)
  return { lines, total_amount: total, can_place: warnings.length === 0, stock_warnings: warnings }
}

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

/** Signed-in admin on the create-order page. Every call is recorded so tests can prove what was and was not sent. */
function checkoutServer(placeOrderResponse: { status: number; body?: unknown } = { status: 201, body: { id: 101 } }) {
  const calls: RecordedCall[] = []
  mockApi(({ method, path, body }) => {
    calls.push({ method, path, body })
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
    if (method === 'GET' && path.startsWith('/users?')) {
      return { status: 200, body: { items: [CUSTOMER], total: 1, page: 1, page_size: 10 } }
    }
    if (method === 'GET' && path.startsWith('/products?')) {
      return { status: 200, body: { items: [WIDGET, GADGET], total: 2, page: 1, page_size: 10 } }
    }
    if (method === 'POST' && path === '/orders/preview') return { status: 200, body: buildPreview(body) }
    if (method === 'POST' && path === '/orders') return placeOrderResponse
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { calls }
}

type User_Event = ReturnType<typeof userEvent.setup>

/**
 * Renders the real app at the new-order route and waits until the signed-in page has appeared.
 * The route first shows "Checking your session" while /auth/me loads, so tests must wait for the page heading.
 */
async function openNewOrder(path = '/dashboard/orders/new') {
  const rendered = renderApp(path)
  await screen.findByRole('heading', { name: 'New order' })
  return rendered
}

async function chooseCustomer(user: User_Event) {
  await user.type(await screen.findByLabelText('Search by name or email'), 'ada')
  await user.click(await screen.findByRole('button', { name: /Ada Lovelace/ }))
}

async function addProduct(user: User_Event, name: string) {
  await user.click(await screen.findByRole('button', { name: `Add ${name}` }))
}

async function setQuantity(user: User_Event, product: string, value: string) {
  const input = await screen.findByLabelText(`Quantity for ${product}`)
  await user.clear(input)
  await user.type(input, value)
}

describe('Create order: preview and total', () => {
  it('shows the total from the preview, and only asks for a preview until Place order is clicked', async () => {
    const { calls } = checkoutServer()
    const user = userEvent.setup()
    await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Widget')

    const linesTable = await screen.findByRole('table')
    expect(await within(linesTable).findByText('PKR 12.50')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Place order' })).toBeEnabled())

    const previews = calls.filter((call) => call.path === '/orders/preview')
    expect(previews.length).toBeGreaterThan(0)
    expect(previews[previews.length - 1]?.body).toEqual({ items: [{ product_id: 3, quantity: 1 }] })
    // The preview reserves nothing and creates no order.
    expect(calls.some((call) => call.method === 'POST' && call.path === '/orders')).toBe(false)
  })
})

describe('Create order: stock and quantities', () => {
  it('warns about insufficient stock and blocks Place order', async () => {
    checkoutServer()
    const user = userEvent.setup()
    await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Gadget')
    await setQuantity(user, 'Gadget', '3')

    expect(await screen.findByText('Only 2 unit(s) of Gadget in stock; 3 requested.')).toBeInTheDocument()
    expect(screen.getByText('Only 2 in stock')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled()
  })

  it('asks for a whole number and does not show a total for an invalid quantity', async () => {
    checkoutServer()
    const user = userEvent.setup()
    await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Widget')
    await setQuantity(user, 'Widget', 'abc')

    expect(await screen.findByText('Enter a whole number from 1 to 1,000.')).toBeInTheDocument()
    expect(screen.getByText('Fix the quantities to see the total.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled()
  })
})

describe('Create order: submitting', () => {
  it('places the order with the chosen customer and products, then opens the new order', async () => {
    const { calls } = checkoutServer({ status: 201, body: { id: 101 } })
    const user = userEvent.setup()
    const { router } = await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Widget')
    const placeOrder = screen.getByRole('button', { name: 'Place order' })
    await waitFor(() => expect(placeOrder).toBeEnabled())
    await user.click(placeOrder)

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders/101'))
    const posted = calls.find((call) => call.method === 'POST' && call.path === '/orders')
    expect(posted?.body).toEqual({ user_id: 7, items: [{ product_id: 3, quantity: 1 }] })
  })

  it('does not allow Place order until a customer is chosen', async () => {
    checkoutServer()
    const user = userEvent.setup()
    await openNewOrder()

    await addProduct(user, 'Widget')

    expect(await screen.findByText('Choose a customer to place the order.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Place order' })).toBeDisabled())
  })

  it('clears a submit error as soon as the quantities change', async () => {
    checkoutServer({ status: 409, body: { detail: 'Insufficient stock for product 3' } })
    const user = userEvent.setup()
    await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Widget')
    const placeOrder = screen.getByRole('button', { name: 'Place order' })
    await waitFor(() => expect(placeOrder).toBeEnabled())
    await user.click(placeOrder)

    expect(await screen.findByText('Insufficient stock for product 3')).toBeInTheDocument()

    await setQuantity(user, 'Widget', '2')

    await waitFor(() => expect(screen.queryByText('Insufficient stock for product 3')).not.toBeInTheDocument())
  })

  it('clears a submit error as soon as the customer changes', async () => {
    checkoutServer({ status: 409, body: { detail: 'User is not active' } })
    const user = userEvent.setup()
    await openNewOrder()

    await chooseCustomer(user)
    await addProduct(user, 'Widget')
    const placeOrder = screen.getByRole('button', { name: 'Place order' })
    await waitFor(() => expect(placeOrder).toBeEnabled())
    await user.click(placeOrder)

    expect(await screen.findByText('User is not active')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear' }))

    await waitFor(() => expect(screen.queryByText('User is not active')).not.toBeInTheDocument())
  })
})
