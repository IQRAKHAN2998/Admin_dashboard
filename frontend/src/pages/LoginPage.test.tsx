import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { adminFixture, healthy, mockApi } from '../test/mockApi'
import { renderApp } from '../test/renderApp'
import { redirectTarget, validateLogin } from './LoginPage'

const VALID_PASSWORD = 'Correct-horse-1'

describe('validateLogin', () => {
  it('requires an email and a password', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({
      email: 'Enter your email address.',
      password: 'Enter your password.',
    })
  })

  it('rejects malformed email addresses and accepts valid ones', () => {
    expect(validateLogin({ email: 'not-an-email', password: 'x' }).email).toMatch(/valid email/)
    expect(validateLogin({ email: '  admin@example.com ', password: 'x' })).toEqual({})
  })
})

describe('redirectTarget', () => {
  it('returns to the requested dashboard page only', () => {
    expect(redirectTarget({ from: '/dashboard/orders?status=paid' })).toBe('/dashboard/orders?status=paid')
    expect(redirectTarget({ from: 'https://evil.example' })).toBe('/dashboard')
    expect(redirectTarget(null)).toBe('/dashboard')
  })
})

describe('LoginPage', () => {
  it('shows field errors and does not call the login API for empty input', async () => {
    const fetchMock = mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 401 }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.click(await screen.findByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(fetchMock.mock.calls.some(([input]) => String(input) === '/api/auth/login')).toBe(false)
  })

  it('rejects a malformed email before sending the request', async () => {
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 401 }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'admin@')
    await user.type(screen.getByLabelText('Password'), VALID_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Enter a valid email address, such as name@example.com.')).toBeInTheDocument()
  })

  it('signs in, then returns the user to the page they originally asked for', async () => {
    let signedIn = false
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') {
        return signedIn ? { status: 200, body: adminFixture('admin') } : { status: 401 }
      }
      if (method === 'POST' && path === '/auth/login') {
        signedIn = true
        return { status: 200, body: { expires_in: 3600 } }
      }
      return { status: 404 }
    })
    const user = userEvent.setup()
    const { router } = renderApp('/dashboard/orders')

    await user.type(await screen.findByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Password'), VALID_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/dashboard/orders'))
    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument()
  })

  it('shows the server message when the credentials are wrong', async () => {
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 401 }
      if (method === 'POST' && path === '/auth/login') {
        return { status: 401, body: { detail: 'Invalid email or password' } }
      }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong-password-1')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('maps server-side field errors onto the inputs', async () => {
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 401 }
      if (method === 'POST' && path === '/auth/login') {
        return {
          status: 422,
          body: {
            detail: 'Request validation failed',
            errors: [{ field: 'password', message: 'Password is required' }],
          },
        }
      }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Password'), VALID_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Password is required')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the backend status indicator', async () => {
    mockApi(({ path }) => (path === '/health' ? healthy() : { status: 401 }))
    renderApp('/login')

    expect(await screen.findByText('Backend is running')).toBeInTheDocument()
  })

  it('sends the CSRF token in the X-CSRF-Token header with the sign-in request', async () => {
    let signedIn = false
    const fetchMock = mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') {
        return signedIn ? { status: 200, body: adminFixture('admin') } : { status: 401 }
      }
      if (method === 'POST' && path === '/auth/login') {
        signedIn = true
        return { status: 200, body: { expires_in: 3600 } }
      }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Password'), VALID_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => {
      const loginCall = fetchMock.mock.calls.find(([input]) => String(input) === '/api/auth/login')
      expect(loginCall).toBeDefined()
      expect(new Headers(loginCall?.[1]?.headers).get('X-CSRF-Token')).toBe('test-csrf-token')
    })
  })

  it('shows the CSRF failure message when the server rejects the sign-in request', async () => {
    mockApi(({ method, path }) => {
      if (path === '/health') return healthy()
      if (method === 'GET' && path === '/auth/me') return { status: 401 }
      if (method === 'POST' && path === '/auth/login') {
        return { status: 403, body: { detail: 'CSRF token missing or invalid' } }
      }
      return { status: 404 }
    })
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Password'), VALID_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('CSRF token missing or invalid')
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
  })
})
