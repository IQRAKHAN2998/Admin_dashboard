import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { api } from './lib/api'
import { adminFixture, healthy, mockApi } from './test/mockApi'
import { renderApp } from './test/renderApp'

/** Server stub for a signed-in admin. The session ends when `session.active` becomes false. */
function sessionServer(role: 'super_admin' | 'admin' | 'viewer', session = { active: true }) {
  return mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') {
      return session.active ? { status: 200, body: adminFixture(role, { name: `Name ${role}` }) } : { status: 401 }
    }
    if (method === 'POST' && path === '/auth/logout') {
      session.active = false
      return { status: 204 }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

describe('protected routes', () => {
  it('redirects anonymous visitors from /dashboard to the login page', async () => {
    mockApi(({ path }) => (path === '/health' ? healthy() : { status: 401 }))

    const { router } = renderApp('/dashboard/users')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('renders the dashboard shell for a signed-in admin', async () => {
    sessionServer('admin')

    renderApp('/dashboard')

    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Name admin' })).toHaveAttribute('href', '/dashboard/profile')
    expect(screen.getByText('Admin')).toBeInTheDocument() // role badge
  })

  it('shows a 404 page for unknown routes, both inside and outside the dashboard', async () => {
    sessionServer('viewer')
    const { unmount } = renderApp('/nowhere')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    unmount()

    renderApp('/dashboard/does-not-exist')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })

  it('serves the login page at /login', async () => {
    mockApi(({ path }) => (path === '/health' ? healthy() : { status: 401 }))

    renderApp('/login')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})

describe('role-based access', () => {
  it('hides the Admins link from viewers in the navigation', async () => {
    sessionServer('viewer')
    renderApp('/dashboard')

    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('link', { name: 'Admins' })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Users' })).toBeInTheDocument()
  })

  it('blocks the Admins page for viewers', async () => {
    sessionServer('viewer')

    const { router } = renderApp('/dashboard/admins')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Admins' })).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/admins')
  })

  it('shows the Admins link and page to super admins', async () => {
    sessionServer('super_admin')

    const { router } = renderApp('/dashboard/admins')

    expect(await screen.findByRole('heading', { name: 'Admins' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Admins' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/admins')
  })

  it('hides the Admins link from regular admins', async () => {
    sessionServer('admin')

    renderApp('/dashboard')

    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('link', { name: 'Admins' })).not.toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Orders' })).toBeInTheDocument()
  })
})

describe('settings route access', () => {
  it.each(['admin', 'viewer'] as const)('blocks the Settings page and hides its link for %s', async (role) => {
    sessionServer(role)

    renderApp('/dashboard/settings')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Settings' })).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument()
  })

  it('opens the Settings page for super admins and lists it in the navigation', async () => {
    sessionServer('super_admin')

    renderApp('/dashboard/settings')

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: 'Settings' })).toBeInTheDocument()
  })
})

describe('create-order route access', () => {
  it('blocks the new-order page for viewers, without rendering the form', async () => {
    sessionServer('viewer')

    const { router } = renderApp('/dashboard/orders/new')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'New order' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Search by name or email')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/dashboard/orders/new')
  })

  it('opens the new-order page for admins', async () => {
    sessionServer('admin')

    renderApp('/dashboard/orders/new')

    expect(await screen.findByRole('heading', { name: 'New order' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Access restricted' })).not.toBeInTheDocument()
  })
})

describe('logout', () => {
  it('posts the logout request with the CSRF header and returns to the login page', async () => {
    document.cookie = 'csrf_token=test-csrf-token; path=/'
    const session = { active: true }
    const fetchMock = sessionServer('admin', session)
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')

    const logoutInit = fetchMock.mock.calls.find(([input]) => String(input) === '/api/auth/logout')?.[1]
    expect(new Headers(logoutInit?.headers).get('X-CSRF-Token')).toBe('test-csrf-token')
  })

  it('still signs the user out locally when the server cannot be reached', async () => {
    document.cookie = 'csrf_token=test-csrf-token; path=/'
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (method === 'POST' && path === '/auth/logout') throw new TypeError('Failed to fetch')
      return { status: 404 }
    })
    const user = userEvent.setup()
    const { router, queryClient } = renderApp('/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(queryClient.getQueryData(['auth', 'me'])).toBeNull()
    expect(screen.queryByText('Your session has ended. Please sign in again.')).not.toBeInTheDocument()
  })
})

describe('expired sessions', () => {
  it('ends the session and explains why when the API answers 401', async () => {
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (path === '/users') return { status: 401, body: { detail: 'Invalid or expired token' } }
      return { status: 404 }
    })
    const { router } = renderApp('/dashboard/users')
    await screen.findByRole('heading', { name: 'Users' })

    await act(async () => {
      await api.get('/users').catch(() => undefined)
    })

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText('Your session has ended. Please sign in again.')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('does not show the session notice for an anonymous visitor', async () => {
    mockApi(({ path }) => (path === '/health' ? healthy() : { status: 401 }))

    renderApp('/login')

    await screen.findByRole('heading', { name: 'Sign in' })
    expect(screen.queryByText('Your session has ended. Please sign in again.')).not.toBeInTheDocument()
  })
})

describe('dashboard shell controls', () => {
  it('switches between light and dark themes', async () => {
    sessionServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard')

    await user.click(await screen.findByRole('button', { name: 'Dark mode' }))

    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(screen.getByRole('button', { name: 'Light mode' })).toBeInTheDocument()
  })

  it('opens the mobile drawer and closes it after choosing a page', async () => {
    sessionServer('admin')
    const user = userEvent.setup()
    renderApp('/dashboard')

    const sidebar = await screen.findByRole('complementary', { name: 'Sidebar' })
    expect(sidebar).toHaveAttribute('data-open', 'false')

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }))
    expect(sidebar).toHaveAttribute('data-open', 'true')

    await user.click(within(sidebar).getByRole('link', { name: 'Products' }))
    await waitFor(() => expect(sidebar).toHaveAttribute('data-open', 'false'))
  })
})
