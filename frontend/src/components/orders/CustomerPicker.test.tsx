import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CustomerPicker } from './CustomerPicker'
import type { User } from '../../features/users/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { createTestQueryClient, renderWithQuery } from '../../test/renderWithQuery'

const ADA: User = {
  id: 7,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: null,
  status: 'active',
  created_at: '2026-01-01T00:00:00Z',
}

/** Records customer-list requests so the status filter can be asserted. */
function customersServer(response: { status: number; body?: unknown } = { status: 200, body: { items: [ADA], total: 1, page: 1, page_size: 10 } }) {
  const requests: string[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
    if (method === 'GET' && path.startsWith('/users?')) {
      requests.push(path)
      return response
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

describe('CustomerPicker', () => {
  it('lists matching customers and reports the one that is picked', async () => {
    customersServer()
    const user = userEvent.setup()
    const onSelect = vi.fn()
    renderWithQuery(
      <CustomerPicker label="Customer" selected={null} onSelect={onSelect} onClear={vi.fn()} />,
    )

    await user.type(screen.getByLabelText('Search by name or email'), 'ada')
    await user.click(await screen.findByRole('button', { name: /Ada Lovelace/ }))

    expect(onSelect).toHaveBeenCalledWith({ id: 7, name: 'Ada Lovelace' })
  })

  it('sends the search text to the server', async () => {
    const { requests } = customersServer()
    const user = userEvent.setup()
    renderWithQuery(<CustomerPicker label="Customer" selected={null} onSelect={vi.fn()} onClear={vi.fn()} />)

    await user.type(screen.getByLabelText('Search by name or email'), 'ada')

    await waitFor(() => expect(requests.some((path) => path.includes('search=ada'))).toBe(true))
  })

  it('shows only active customers when activeOnly is set', async () => {
    const { requests } = customersServer()
    renderWithQuery(
      <CustomerPicker label="Customer" selected={null} onSelect={vi.fn()} onClear={vi.fn()} activeOnly />,
    )

    await waitFor(() => expect(requests.length).toBeGreaterThan(0))
    expect(requests.every((path) => path.includes('status=active'))).toBe(true)
  })

  it('includes every status when activeOnly is not set', async () => {
    const { requests } = customersServer()
    renderWithQuery(<CustomerPicker label="Customer" selected={null} onSelect={vi.fn()} onClear={vi.fn()} />)

    await waitFor(() => expect(requests.length).toBeGreaterThan(0))
    expect(requests.some((path) => path.includes('status='))).toBe(false)
  })

  it('shows the chosen customer and calls onClear when Clear is pressed', async () => {
    customersServer()
    const user = userEvent.setup()
    const onClear = vi.fn()
    renderWithQuery(
      <CustomerPicker label="Customer" selected={{ id: 7, name: 'Ada Lovelace' }} onSelect={vi.fn()} onClear={onClear} />,
    )

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
    expect(screen.queryByLabelText('Search by name or email')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Clear' }))

    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('says no customers match when the search finds nothing', async () => {
    customersServer({ status: 200, body: { items: [], total: 0, page: 1, page_size: 10 } })
    renderWithQuery(<CustomerPicker label="Customer" selected={null} onSelect={vi.fn()} onClear={vi.fn()} />)

    expect(await screen.findByText('No matching customers.')).toBeInTheDocument()
  })

  it('shows an error when the customer list cannot be loaded', async () => {
    customersServer({ status: 500, body: { detail: 'Server error' } })
    renderWithQuery(
      <CustomerPicker label="Customer" selected={null} onSelect={vi.fn()} onClear={vi.fn()} />,
      createTestQueryClient(),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('Customers could not be loaded.')
  })
})
