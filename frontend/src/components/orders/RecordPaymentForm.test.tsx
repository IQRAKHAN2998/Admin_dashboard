import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { RecordPaymentForm } from './RecordPaymentForm'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderWithQuery } from '../../test/renderWithQuery'

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

/** Records every call. The payment endpoint answers with the given response. */
function paymentServer(response: { status: number; body?: unknown } = { status: 201, body: { id: 9 } }) {
  const calls: RecordedCall[] = []
  mockApi(({ method, path, body }) => {
    calls.push({ method, path, body })
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
    if (method === 'POST' && path === '/orders/5/transactions') return response
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { calls }
}

/** Still payable is 10.00 (1000 hundredths) in every test below. */
function renderForm() {
  return renderWithQuery(<RecordPaymentForm orderId={5} amountStillPayableMinor={1000} />)
}

function paymentPosts(calls: RecordedCall[]) {
  return calls.filter((call) => call.method === 'POST' && call.path === '/orders/5/transactions')
}

describe('RecordPaymentForm', () => {
  it('shows the amount still payable as a hint', () => {
    paymentServer()
    renderForm()

    expect(screen.getByText('Still payable: PKR 10.00')).toBeInTheDocument()
  })

  it('asks for an amount and sends nothing when the amount is empty', async () => {
    const { calls } = paymentServer()
    const user = userEvent.setup()
    renderForm()

    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(await screen.findByText('Enter the payment amount.')).toBeInTheDocument()
    expect(paymentPosts(calls)).toHaveLength(0)
  })

  it('rejects an amount above the amount still payable and sends nothing', async () => {
    const { calls } = paymentServer()
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText('Amount (PKR)'), '10.01')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(await screen.findByText('This is more than the amount still payable (PKR 10.00).')).toBeInTheDocument()
    expect(paymentPosts(calls)).toHaveLength(0)
  })

  it('records a valid payment with the chosen method and status, then clears the amount', async () => {
    const { calls } = paymentServer()
    const user = userEvent.setup()
    renderForm()

    const amount = screen.getByLabelText('Amount (PKR)')
    await user.type(amount, '10.00')
    await user.selectOptions(screen.getByLabelText('Payment method'), 'cash')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(await screen.findByText('Payment recorded.')).toBeInTheDocument()
    expect(paymentPosts(calls)[0]?.body).toEqual({ amount: '10.00', payment_method: 'cash', status: 'succeeded' })
    expect(amount).toHaveValue('')
  })

  it('shows a server field error on the amount field', async () => {
    paymentServer({
      status: 422,
      body: {
        detail: 'Request validation failed',
        errors: [{ field: 'amount', message: 'Amount is not allowed for this order' }],
      },
    })
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText('Amount (PKR)'), '5.00')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    expect(await screen.findByText('Amount is not allowed for this order')).toBeInTheDocument()
    expect(screen.getByLabelText('Amount (PKR)')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('Payment recorded.')).not.toBeInTheDocument()
  })

  it('shows the server message at the top of the form when the payment cap is exceeded', async () => {
    paymentServer({ status: 409, body: { detail: 'Payment exceeds the remaining order balance' } })
    const user = userEvent.setup()
    renderForm()

    await user.type(screen.getByLabelText('Amount (PKR)'), '5.00')
    await user.click(screen.getByRole('button', { name: 'Record payment' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Payment exceeds the remaining order balance'))
    expect(screen.queryByText('Payment recorded.')).not.toBeInTheDocument()
  })
})
