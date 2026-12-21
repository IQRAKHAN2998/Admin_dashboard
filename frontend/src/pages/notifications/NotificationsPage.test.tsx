import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { AppNotification } from '../../features/notifications/types'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import { createTestQueryClient } from '../../test/renderWithQuery'
import type { AdminRole } from '../../types/api'

const LOW_STOCK: AppNotification = {
  id: 1,
  admin_id: 9,
  type: 'low_stock',
  title: 'Low stock: Mug',
  message: 'Mug has 4 unit(s) left.',
  link: '/dashboard/products/3',
  is_read: false,
  created_at: '2026-12-18T10:00:00Z',
}

const GENERAL: AppNotification = {
  id: 2,
  admin_id: 9,
  type: 'general',
  title: 'Stock count due',
  message: 'Count the shelves on Friday.',
  link: null,
  is_read: true,
  created_at: '2026-12-17T09:00:00Z',
}

interface RecordedRequest {
  method: string
  path: string
}

function notificationsServer(
  options: { items?: AppNotification[]; role?: AdminRole; listError?: boolean; unread?: number } = {},
) {
  const items = options.items ?? [LOW_STOCK, GENERAL]
  const requests: RecordedRequest[] = []
  mockApi(({ method, path }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(options.role ?? 'admin') }
    if (method === 'GET' && path === '/notifications/unread-count') {
      return { status: 200, body: { unread: options.unread ?? 1 } }
    }
    if (method === 'GET' && path.startsWith('/notifications?')) {
      requests.push({ method, path })
      if (options.listError) return { status: 500, body: { detail: 'Could not load notifications' } }
      return { status: 200, body: { items, total: items.length, page: 1, page_size: 10 } }
    }
    if (method === 'PATCH' && path === '/notifications/1/read') {
      requests.push({ method, path })
      return { status: 200, body: { ...LOW_STOCK, is_read: true } }
    }
    if (method === 'POST' && path === '/notifications/read-all') {
      requests.push({ method, path })
      return { status: 200, body: { updated: 1 } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { requests }
}

describe('Notifications page: list', () => {
  it('lists each notification with its type and read state', async () => {
    notificationsServer()
    renderApp('/dashboard/notifications')

    const table = await screen.findByRole('table')
    expect(await within(table).findByText('Low stock: Mug')).toBeInTheDocument()
    expect(within(table).getByText('Low stock')).toBeInTheDocument()
    expect(within(table).getByText('Unread')).toBeInTheDocument()
    expect(within(table).getByText('Read')).toBeInTheDocument()
  })

  it('links a notification to the page it is about, and only when it has a link', async () => {
    notificationsServer()
    renderApp('/dashboard/notifications')

    const table = await screen.findByRole('table')
    const links = await within(table).findAllByRole('link', { name: 'Open Low stock: Mug' })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/dashboard/products/3')
  })

  it('shows an empty state when there are no notifications', async () => {
    notificationsServer({ items: [] })
    renderApp('/dashboard/notifications')

    expect(await screen.findByText('No notifications')).toBeInTheDocument()
  })

  it('shows the server message when the list cannot be loaded', async () => {
    notificationsServer({ listError: true })
    renderApp('/dashboard/notifications', createTestQueryClient())

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load notifications')
  })

  it('is open to viewers', async () => {
    notificationsServer({ role: 'viewer' })
    renderApp('/dashboard/notifications')

    expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.queryByText('Access restricted')).not.toBeInTheDocument()
  })
})

describe('Notifications page: filters', () => {
  it('asks the server for the chosen type', async () => {
    const { requests } = notificationsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/notifications')
    await screen.findByText('Low stock: Mug')

    await user.selectOptions(screen.getByLabelText('Type'), 'low_stock')

    await waitFor(() => expect(requests.some((request) => request.path.includes('type=low_stock'))).toBe(true))
  })

  it('asks the server for unread notifications only', async () => {
    const { requests } = notificationsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/notifications')
    await screen.findByText('Low stock: Mug')

    await user.selectOptions(screen.getByLabelText('Show'), 'unread')

    await waitFor(() => expect(requests.some((request) => request.path.includes('is_read=false'))).toBe(true))
  })
})

describe('Notifications page: actions', () => {
  it('marks one notification as read', async () => {
    const { requests } = notificationsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/notifications')
    await screen.findByText('Low stock: Mug')

    await user.click(screen.getByRole('button', { name: 'Mark "Low stock: Mug" as read' }))

    await waitFor(() =>
      expect(requests.some((request) => request.method === 'PATCH' && request.path === '/notifications/1/read')).toBe(true),
    )
  })

  it('marks all notifications as read', async () => {
    const { requests } = notificationsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/notifications')
    await screen.findByText('Low stock: Mug')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeEnabled())

    await user.click(screen.getByRole('button', { name: 'Mark all as read' }))

    await waitFor(() =>
      expect(requests.some((request) => request.method === 'POST' && request.path === '/notifications/read-all')).toBe(true),
    )
  })

  it('disables mark all as read when nothing is unread', async () => {
    notificationsServer({ unread: 0 })
    renderApp('/dashboard/notifications')

    await screen.findByText('Low stock: Mug')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled())
  })
})
