import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { createTestQueryClient, renderApp } from '../../test/renderApp'
import type { Admin, AdminRole } from '../../types/api'

const CREATED_AT = '2026-01-01T00:00:00Z'
const ADA: Admin = { id: 1, name: 'Ada', email: 'ada@example.com', role: 'super_admin', is_active: true, created_at: CREATED_AT }
const BOB: Admin = { id: 2, name: 'Bob', email: 'bob@example.com', role: 'viewer', is_active: true, created_at: CREATED_AT }
const CAL: Admin = { id: 3, name: 'Cal', email: 'cal@example.com', role: 'admin', is_active: false, created_at: CREATED_AT }
const EVERYONE = [ADA, BOB, CAL]

interface AdminServerOptions {
  /** Role of the signed-in admin. Defaults to super admin, the only role that may open this page. */
  role?: AdminRole
  list?: ApiResult
  patch?: ApiResult
  create?: ApiResult
}

/** Signed-in super admin (Ada) with three admin accounts. Every request is recorded by the fetch mock. */
function adminsServer(options: AdminServerOptions = {}) {
  return mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') {
      return { status: 200, body: { ...adminFixture(ADA.role), ...ADA, role: options.role ?? ADA.role } }
    }
    if (method === 'GET' && path.startsWith('/admins?')) {
      return options.list ?? { status: 200, body: { items: EVERYONE, total: EVERYONE.length, page: 1, page_size: 10 } }
    }
    if (method === 'PATCH' && path.startsWith('/admins/')) {
      if (options.patch) return options.patch
      const target = EVERYONE.find((admin) => path === `/admins/${admin.id}`) ?? BOB
      return { status: 200, body: { ...target, ...(body as Partial<Admin>) } }
    }
    if (method === 'POST' && path === '/admins') {
      return options.create ?? { status: 201, body: { ...BOB, id: 4, name: 'Dee', email: 'dee@example.com' } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

type FetchMock = ReturnType<typeof adminsServer>

/** Recorded requests with the given HTTP method whose URL contains the pattern. */
function requestsTo(fetchMock: FetchMock, method: string, pattern: string) {
  return fetchMock.mock.calls.filter(
    ([input, init]) => (init?.method ?? 'GET') === method && String(input).includes(pattern),
  )
}

/** JSON body of the first recorded request matching the method and pattern. */
function bodyOf(fetchMock: FetchMock, method: string, pattern: string): unknown {
  const [call] = requestsTo(fetchMock, method, pattern)
  return call ? JSON.parse(String(call[1]?.body)) : undefined
}

/** Leave every request to the given path prefix unanswered, so the loading state stays on screen. */
function holdRequestsTo(prefix: string) {
  const answer = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith(prefix) ? new Promise<Response>(() => {}) : answer(input, init),
  )
}

describe('Admins list', () => {
  it('lists admins with their role and status, marks your own account, and offers actions for others only', async () => {
    adminsServer()
    renderApp('/dashboard/admins')

    expect(await screen.findByText('Bob')).toBeInTheDocument()
    expect(screen.getByText('(you)')).toBeInTheDocument()
    expect(screen.getByText('Your account')).toBeInTheDocument()
    expect(screen.getByLabelText('Role for Bob')).toHaveValue('viewer')
    expect(within(screen.getByRole('table')).getByText('Inactive')).toBeInTheDocument()
    // Own row has no action button. Bob is active (Deactivate), Cal is inactive (Activate).
    expect(screen.getAllByRole('button', { name: /^Deactivate / })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Activate / })).toHaveLength(1)
  })

  it('filters by role and sends the choice to the server', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.selectOptions(screen.getByLabelText('Role'), 'viewer')

    await waitFor(() => expect(requestsTo(fetchMock, 'GET', 'role=viewer')).not.toHaveLength(0))
  })

  it('filters by status and sends the choice to the server', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.selectOptions(screen.getByLabelText('Status'), 'inactive')

    await waitFor(() => expect(requestsTo(fetchMock, 'GET', 'is_active=false')).not.toHaveLength(0))
  })

  it('searches by name or email', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.type(screen.getByLabelText('Search'), 'cal')

    await waitFor(() => expect(requestsTo(fetchMock, 'GET', 'search=cal')).not.toHaveLength(0))
  })

  it('shows an empty state when no admin matches', async () => {
    adminsServer({ list: { status: 200, body: { items: [], total: 0, page: 1, page_size: 10 } } })
    renderApp('/dashboard/admins')

    expect(await screen.findByText('No admins found')).toBeInTheDocument()
  })

  it('shows a loading state while the list is loading', async () => {
    adminsServer()
    holdRequestsTo('/api/admins')
    renderApp('/dashboard/admins')

    expect(await screen.findByRole('status', { name: 'Loading admins' })).toBeInTheDocument()
  })

  it('shows the server message when the list cannot be loaded', async () => {
    adminsServer({ list: { status: 500 } })
    renderApp('/dashboard/admins', createTestQueryClient())

    expect(await screen.findByRole('alert')).toHaveTextContent('The server ran into a problem. Please try again.')
  })

  it('does not request the admin list for regular admins', async () => {
    const fetchMock = adminsServer({ role: 'admin' })
    renderApp('/dashboard/admins')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input).startsWith('/api/admins'))).toBe(false)
  })
})

describe('Changing admin accounts', () => {
  it('changes another admin role', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.selectOptions(screen.getByLabelText('Role for Bob'), 'admin')

    await waitFor(() => expect(bodyOf(fetchMock, 'PATCH', '/admins/2')).toEqual({ role: 'admin' }))
  })

  it('deactivates an active admin', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.click(screen.getByRole('button', { name: 'Deactivate Bob' }))

    await waitFor(() => expect(bodyOf(fetchMock, 'PATCH', '/admins/2')).toEqual({ is_active: false }))
  })

  it('reactivates an inactive admin', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Cal')

    await user.click(screen.getByRole('button', { name: 'Activate Cal' }))

    await waitFor(() => expect(bodyOf(fetchMock, 'PATCH', '/admins/3')).toEqual({ is_active: true }))
  })

  it('shows the server message when a change is rejected', async () => {
    adminsServer({
      patch: { status: 409, body: { detail: 'At least one active super admin must remain' } },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.selectOptions(screen.getByLabelText('Role for Bob'), 'admin')

    expect(await screen.findByRole('alert')).toHaveTextContent('At least one active super admin must remain')
  })
})

describe('Creating an admin', () => {
  it('creates an admin with a normalised email and the viewer role by default', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.click(screen.getByRole('button', { name: 'New admin' }))
    const dialog = await screen.findByRole('dialog', { name: 'New admin' })
    // Paste whole values instead of typing each character: the same input is still exercised,
    // but the test no longer spends its time budget on per-keystroke re-renders.
    await user.click(within(dialog).getByLabelText('Name'))
    await user.paste('  Dee  ')
    await user.click(within(dialog).getByLabelText('Email'))
    await user.paste('Dee@Example.com')
    await user.click(within(dialog).getByLabelText('Temporary password'))
    await user.paste('Fresh-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Create admin' }))

    await waitFor(() =>
      expect(bodyOf(fetchMock, 'POST', '/admins')).toEqual({
        name: 'Dee',
        email: 'dee@example.com',
        password: 'Fresh-pass-1',
        role: 'viewer',
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New admin' })).not.toBeInTheDocument())
  })

  it('checks the form before sending and explains what is missing', async () => {
    const fetchMock = adminsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.click(screen.getByRole('button', { name: 'New admin' }))
    const dialog = await screen.findByRole('dialog', { name: 'New admin' })
    await user.type(within(dialog).getByLabelText('Email'), 'not-an-email')
    await user.type(within(dialog).getByLabelText('Temporary password'), 'nodigitshere')
    await user.click(within(dialog).getByRole('button', { name: 'Create admin' }))

    expect(await within(dialog).findByText('Enter a name.')).toBeInTheDocument()
    expect(within(dialog).getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(within(dialog).getByText('Password must contain at least one letter and one digit.')).toBeInTheDocument()
    expect(requestsTo(fetchMock, 'POST', '/admins')).toHaveLength(0)
  })

  it('shows the server message when the email is already used', async () => {
    adminsServer({ create: { status: 409, body: { detail: 'An admin with this email already exists' } } })
    const user = userEvent.setup()
    renderApp('/dashboard/admins')
    await screen.findByText('Bob')

    await user.click(screen.getByRole('button', { name: 'New admin' }))
    const dialog = await screen.findByRole('dialog', { name: 'New admin' })
    await user.type(within(dialog).getByLabelText('Name'), 'Dee')
    await user.type(within(dialog).getByLabelText('Email'), 'bob@example.com')
    await user.type(within(dialog).getByLabelText('Temporary password'), 'Fresh-pass-1')
    await user.click(within(dialog).getByRole('button', { name: 'Create admin' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('An admin with this email already exists')
  })
})
