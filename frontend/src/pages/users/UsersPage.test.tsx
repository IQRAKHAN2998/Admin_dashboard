import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { User } from '../../features/users/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole, Page } from '../../types/api'

const USERS: User[] = [
  { id: 1, name: 'Ada Lovelace', email: 'ada@example.com', phone: null, status: 'active', created_at: '2026-01-05T10:00:00Z' },
  {
    id: 2,
    name: 'Bilal Khan',
    email: 'bilal@example.com',
    phone: '+92 300 1234567',
    status: 'blocked',
    created_at: '2026-02-01T10:00:00Z',
  },
]

function usersPage(items: User[], total = items.length): Page<User> {
  return { items, total, page: 1, page_size: 10 }
}

/** Signed-in admin whose customer list answers with the given page, or fails with 400 when asked. */
function usersServer(role: AdminRole, answer: Page<User> | 'error' = usersPage(USERS)) {
  return mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'GET' && path.startsWith('/users?')) {
      if (answer === 'error') return { status: 400, body: { detail: 'Customers unavailable' } }
      return { status: 200, body: answer }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

function requestedUrls(fetchMock: ReturnType<typeof usersServer>): string[] {
  return fetchMock.mock.calls.map(([input]) => String(input))
}

describe('Users list', () => {
  it('lists customers with links to their detail pages and status badges', async () => {
    usersServer('admin')
    renderApp('/dashboard/users')

    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Ada Lovelace' })).toHaveAttribute('href', '/dashboard/users/1')

    const table = screen.getByRole('table')
    expect(within(table).getByText('bilal@example.com')).toBeInTheDocument()
    expect(within(table).getByText('Blocked')).toBeInTheDocument()
  })

  it('shows the create action to admins but not to viewers', async () => {
    usersServer('viewer')
    const { unmount } = renderApp('/dashboard/users')
    await screen.findByRole('link', { name: 'Ada Lovelace' })
    expect(screen.queryByRole('button', { name: 'New customer' })).not.toBeInTheDocument()
    unmount()

    usersServer('admin')
    renderApp('/dashboard/users')
    expect(await screen.findByRole('button', { name: 'New customer' })).toBeInTheDocument()
  })

  it('opens the new customer form from the create action', async () => {
    usersServer('admin')
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users')

    await user.click(await screen.findByRole('button', { name: 'New customer' }))

    expect(router.state.location.pathname).toBe('/dashboard/users/new')
  })

  it('searches by name or email', async () => {
    const fetchMock = usersServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/users')
    await screen.findByRole('link', { name: 'Ada Lovelace' })

    await user.type(screen.getByRole('searchbox', { name: 'Search by name or email' }), 'ada')

    await waitFor(() => expect(requestedUrls(fetchMock).some((url) => url.includes('search=ada'))).toBe(true))
  })

  it('filters by status', async () => {
    const fetchMock = usersServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard/users')
    await screen.findByRole('link', { name: 'Ada Lovelace' })

    await user.selectOptions(screen.getByLabelText('Status'), 'blocked')

    await waitFor(() => expect(requestedUrls(fetchMock).some((url) => url.includes('status=blocked'))).toBe(true))
  })

  it('moves between pages of results', async () => {
    const fetchMock = usersServer('admin', usersPage(USERS, 25))
    const user = userEvent.setup()
    renderApp('/dashboard/users')
    await screen.findByRole('link', { name: 'Ada Lovelace' })

    await user.click(screen.getByRole('button', { name: 'Next' }))

    await waitFor(() => expect(requestedUrls(fetchMock).some((url) => url.includes('page=2'))).toBe(true))
  })

  it('shows an empty state when no customer matches', async () => {
    usersServer('admin', usersPage([]))
    renderApp('/dashboard/users')

    expect(await screen.findByText('No customers found')).toBeInTheDocument()
  })

  it('shows the server message when customers cannot be loaded', async () => {
    usersServer('admin', 'error')
    renderApp('/dashboard/users')

    expect(await screen.findByRole('alert')).toHaveTextContent('Customers unavailable')
  })
})
