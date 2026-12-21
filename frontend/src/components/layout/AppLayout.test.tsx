import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { adminFixture, mockApi } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'

describe('AppLayout skip link', () => {
  it('is the first focusable control and points at the main content', async () => {
    mockApi(({ method, path }) => {
      if (method === 'GET' && path === '/auth/me') return { status: 200, body: adminFixture('admin') }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    const skip = await screen.findByRole('link', { name: 'Skip to main content' })
    expect(skip).toHaveAttribute('href', '#main-content')
    expect(document.getElementById('main-content')).toHaveAttribute('tabindex', '-1')

    await user.tab()
    expect(skip).toHaveFocus()
  })
})
