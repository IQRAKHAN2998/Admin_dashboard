import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { adminFixture, mockApi, type ApiResult } from '../test/mockApi'
import { renderWithQuery } from '../test/renderWithQuery'
import { AuthProvider, useAuth } from './auth'

/** Shows the auth state and the display timezone so a test can read both. */
function Probe() {
  const { status, displayTimezone } = useAuth()
  return <p>{`${status}|${displayTimezone}`}</p>
}

function answerMeWith(result: ApiResult) {
  mockApi(({ method, path }) => {
    if (method === 'GET' && path === '/auth/me') return result
    return { status: 404, body: { detail: 'Not found' } }
  })
}

describe('AuthProvider display timezone', () => {
  it('uses the saved display timezone from /auth/me', async () => {
    answerMeWith({ status: 200, body: { ...adminFixture('viewer'), display_timezone: 'UTC' } })
    renderWithQuery(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(await screen.findByText('authenticated|UTC')).toBeInTheDocument()
  })

  it('uses Asia/Karachi when the response carries no timezone', async () => {
    answerMeWith({ status: 200, body: adminFixture('viewer') })
    renderWithQuery(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(await screen.findByText('authenticated|Asia/Karachi')).toBeInTheDocument()
  })

  it('uses Asia/Karachi while signed out', async () => {
    answerMeWith({ status: 401, body: { detail: 'Not signed in' } })
    renderWithQuery(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(await screen.findByText('anonymous|Asia/Karachi')).toBeInTheDocument()
  })
})
