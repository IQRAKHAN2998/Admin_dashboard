import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AuthProvider } from '../../lib/auth'
import { adminFixture, mockApi } from '../../test/mockApi'
import { renderWithQuery } from '../../test/renderWithQuery'
import { useUpdateSettings } from './useSettings'

const SAVED = { display_timezone: 'UTC', default_currency: 'PKR', low_stock_threshold: 5 }

function SaveTimezone() {
  const update = useUpdateSettings()
  return (
    <button type="button" onClick={() => update.mutate({ display_timezone: 'UTC' })}>
      Save timezone
    </button>
  )
}

describe('useUpdateSettings', () => {
  it('refreshes the signed-in session after a save, so the new display timezone takes effect', async () => {
    const fetchMock = mockApi(({ method, path }) => {
      if (method === 'GET' && path === '/auth/me') {
        return { status: 200, body: { ...adminFixture('super_admin'), display_timezone: 'Asia/Karachi' } }
      }
      if (method === 'PATCH' && path === '/settings') return { status: 200, body: SAVED }
      return { status: 404, body: { detail: 'Not found' } }
    })
    const sessionRequests = () => fetchMock.mock.calls.filter(([input]) => String(input) === '/api/auth/me').length

    renderWithQuery(
      <AuthProvider>
        <SaveTimezone />
      </AuthProvider>,
    )
    await waitFor(() => expect(sessionRequests()).toBe(1))

    await userEvent.click(screen.getByRole('button', { name: 'Save timezone' }))

    await waitFor(() => expect(sessionRequests()).toBe(2))
  })
})
