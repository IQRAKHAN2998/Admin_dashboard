import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOTIFICATION_POLL_INTERVAL_MS } from '../../features/notifications/useNotifications'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import { renderWithQuery } from '../../test/renderWithQuery'
import { NotificationBell } from './NotificationBell'

afterEach(() => {
  vi.useRealTimers()
})

/** Counts unread-count requests. The unread value can be changed between polls. */
function unreadServer(unread: () => number, status = 200) {
  const requests: string[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/notifications/unread-count') {
      requests.push(path)
      return status === 200 ? { status, body: { unread: unread() } } : { status, body: { detail: 'Server error' } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

function renderBell() {
  return renderWithQuery(
    <MemoryRouter>
      <NotificationBell />
    </MemoryRouter>,
  )
}

describe('NotificationBell', () => {
  it('shows the unread count in its label and badge, and links to the notifications page', async () => {
    unreadServer(() => 3)
    renderBell()

    const link = await screen.findByRole('link', { name: 'Notifications, 3 unread' })
    expect(link).toHaveTextContent('3')
    expect(link).toHaveAttribute('href', '/dashboard/notifications')
  })

  it('shows 99+ when there are more than 99 unread notifications', async () => {
    unreadServer(() => 120)
    renderBell()

    const link = await screen.findByRole('link', { name: 'Notifications, 120 unread' })
    expect(link).toHaveTextContent('99+')
  })

  it('shows no badge when nothing is unread', async () => {
    unreadServer(() => 0)
    renderBell()

    const link = await screen.findByRole('link', { name: 'Notifications' })
    expect(link.textContent).toBe('')
  })

  it('stays quiet when the count cannot be loaded, without adding an alert to the page', async () => {
    const { requests } = unreadServer(() => 0, 500)
    renderBell()

    await waitFor(() => expect(requests).toHaveLength(1))
    expect(screen.getByRole('link', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('polls for the unread count every 30 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { requests } = unreadServer(() => 1)
    renderBell()
    await screen.findByRole('link', { name: 'Notifications, 1 unread' })
    const initial = requests.length

    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_INTERVAL_MS)
    })

    expect(requests.length).toBeGreaterThan(initial)
  })

  it('stops polling once the bell is removed from the screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { requests } = unreadServer(() => 1)
    const { unmount } = renderBell()
    await screen.findByRole('link', { name: 'Notifications, 1 unread' })

    unmount()
    const afterUnmount = requests.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_INTERVAL_MS * 3)
    })

    expect(requests.length).toBe(afterUnmount)
  })

  it('stops polling after the admin logs out', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const requests: string[] = []
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      if (method === 'GET' && path === '/notifications/unread-count') {
        requests.push(path)
        return { status: 200, body: { unread: 2 } }
      }
      if (method === 'POST' && path === '/auth/logout') return { status: 204 }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const user = userEvent.setup()
    renderApp('/dashboard/analytics')
    await screen.findByRole('link', { name: 'Notifications, 2 unread' })

    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await waitFor(() => expect(screen.queryByRole('link', { name: /^Notifications/ })).not.toBeInTheDocument())
    const afterLogout = requests.length
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTIFICATION_POLL_INTERVAL_MS * 3)
    })

    expect(requests.length).toBe(afterLogout)
  })
})
