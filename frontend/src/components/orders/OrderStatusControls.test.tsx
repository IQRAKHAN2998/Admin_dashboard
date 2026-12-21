import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { OrderStatusControls } from './OrderStatusControls'
import type { Order } from '../../features/orders/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderWithQuery } from '../../test/renderWithQuery'

const PAID_ORDER: Order = {
  id: 5,
  user_id: 7,
  customer_name: 'Ada Lovelace',
  total_amount: '25.00',
  paid_amount: '25.00',
  balance_due: '0.00',
  status: 'paid',
  allowed_transitions: ['shipped', 'cancelled'],
  created_at: '2026-12-15T10:00:00Z',
  items: [],
}

const PENDING_ORDER: Order = { ...PAID_ORDER, status: 'pending', allowed_transitions: ['paid', 'cancelled'] }

const DELIVERED_ORDER: Order = { ...PAID_ORDER, status: 'delivered', allowed_transitions: [] }

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

/** Records every call. The status endpoint answers with the given response. */
function statusServer(response: { status: number; body?: unknown } = { status: 200, body: PAID_ORDER }) {
  const calls: RecordedCall[] = []
  mockApi(({ method, path, body }) => {
    calls.push({ method, path, body })
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
    if (method === 'PATCH' && path === '/orders/5/status') return response
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { calls }
}

function patchCalls(calls: RecordedCall[]) {
  return calls.filter((call) => call.method === 'PATCH')
}

describe('OrderStatusControls: allowed transitions', () => {
  it('shows the current status and only the transitions the order allows', () => {
    statusServer()
    renderWithQuery(<OrderStatusControls order={PAID_ORDER} />)

    expect(screen.getByText('Paid')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark as shipped' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel order' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as delivered' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark as paid' })).not.toBeInTheDocument()
  })

  it('says no changes are allowed when the order has no further transitions', () => {
    statusServer()
    renderWithQuery(<OrderStatusControls order={DELIVERED_ORDER} />)

    expect(screen.getByText('No further status changes are allowed.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('sends a non-cancel change straight away', async () => {
    const { calls } = statusServer({ status: 200, body: { ...PAID_ORDER, status: 'shipped', allowed_transitions: ['delivered'] } })
    const user = userEvent.setup()
    renderWithQuery(<OrderStatusControls order={PAID_ORDER} />)

    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }))

    await waitFor(() => expect(patchCalls(calls)).toHaveLength(1))
    expect(patchCalls(calls)[0]?.body).toEqual({ status: 'shipped' })
  })

  it('offers Mark as paid on a pending order', () => {
    statusServer()
    renderWithQuery(<OrderStatusControls order={PENDING_ORDER} />)

    expect(screen.getByRole('button', { name: 'Mark as paid' })).toBeInTheDocument()
  })
})

describe('OrderStatusControls: cancellation confirmation', () => {
  it('asks for confirmation before cancelling, and sends nothing when the admin keeps the order', async () => {
    const { calls } = statusServer()
    const user = userEvent.setup()
    renderWithQuery(<OrderStatusControls order={PAID_ORDER} />)

    await user.click(screen.getByRole('button', { name: 'Cancel order' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Cancel this order?')).toBeInTheDocument()
    expect(patchCalls(calls)).toHaveLength(0)

    await user.click(within(dialog).getByRole('button', { name: 'Keep order' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(patchCalls(calls)).toHaveLength(0)
  })

  it('cancels the order only after the admin confirms in the dialog', async () => {
    const { calls } = statusServer({ status: 200, body: { ...PAID_ORDER, status: 'cancelled', allowed_transitions: [] } })
    const user = userEvent.setup()
    renderWithQuery(<OrderStatusControls order={PAID_ORDER} />)

    await user.click(screen.getByRole('button', { name: 'Cancel order' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }))

    await waitFor(() => expect(patchCalls(calls)).toHaveLength(1))
    expect(patchCalls(calls)[0]?.body).toEqual({ status: 'cancelled' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('OrderStatusControls: errors', () => {
  it('shows the server message when a status change is refused', async () => {
    statusServer({ status: 409, body: { detail: 'Cannot change order status from paid to pending' } })
    const user = userEvent.setup()
    renderWithQuery(<OrderStatusControls order={PAID_ORDER} />)

    await user.click(screen.getByRole('button', { name: 'Mark as shipped' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot change order status from paid to pending')
  })
})
