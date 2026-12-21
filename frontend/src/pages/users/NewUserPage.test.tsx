import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { adminFixture, healthy, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole } from '../../types/api'

function newCustomerServer(role: AdminRole) {
  const posts: unknown[] = []
  const fetchMock = mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture(role) }
    if (method === 'POST' && path === '/users') {
      posts.push(body)
      return {
        status: 201,
        body: { id: 5, name: 'Ada Lovelace', email: 'ada@example.com', phone: null, status: 'active', created_at: '2026-12-16T00:00:00Z' },
      }
    }
    if (method === 'GET' && path === '/users/5') {
      return { status: 200, body: { id: 5, name: 'Ada Lovelace', email: 'ada@example.com', phone: null, status: 'active', created_at: '2026-12-16T00:00:00Z' } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return { fetchMock, posts }
}

describe('New customer page', () => {
  it('is restricted for viewers', async () => {
    newCustomerServer('viewer')
    renderApp('/dashboard/users/new')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Create customer' })).not.toBeInTheDocument()
  })

  it('creates a customer and opens its profile', async () => {
    const { posts } = newCustomerServer('admin')
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/users/new')

    await user.type(await screen.findByLabelText('Name'), '  Ada Lovelace  ')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Create customer' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/users/5'))
    expect(posts[0]).toEqual({ name: 'Ada Lovelace', email: 'ada@example.com', phone: null, status: 'active' })
  })
})
