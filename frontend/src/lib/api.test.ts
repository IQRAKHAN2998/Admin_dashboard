import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, apiRequest, normalizeError, readCookie, setUnauthorizedHandler } from './api'
import { mockApi } from '../test/mockApi'

describe('api client', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
    document.cookie = 'csrf_token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
  })

  it('sends same-origin credentials and never an Authorization header', async () => {
    const fetchMock = mockApi(() => ({ status: 200, body: [] }))

    await api.get('/users')

    const init = fetchMock.mock.calls[0][1]
    expect(init?.credentials).toBe('same-origin')
    expect(new Headers(init?.headers).has('Authorization')).toBe(false)
  })

  it('adds the CSRF header to unsafe methods only', async () => {
    document.cookie = 'csrf_token=abc123; path=/'
    const fetchMock = mockApi(() => ({ status: 200, body: {} }))

    await api.get('/users')
    await api.post('/users', { name: 'Ada' })

    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).has('X-CSRF-Token')).toBe(false)
    expect(new Headers(fetchMock.mock.calls[1][1]?.headers).get('X-CSRF-Token')).toBe('abc123')
  })

  it('fetches the CSRF cookie first, then sends the POST with that token in the header', async () => {
    const fetchMock = mockApi(() => ({ status: 204 }))

    await api.post('/auth/logout')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [csrfInput, csrfInit] = fetchMock.mock.calls[0]
    expect(String(csrfInput)).toBe('/api/auth/csrf')
    expect(csrfInit?.method).toBe('GET')
    expect(new Headers(csrfInit?.headers).has('X-CSRF-Token')).toBe(false)

    const [postInput, postInit] = fetchMock.mock.calls[1]
    expect(String(postInput)).toBe('/api/auth/logout')
    expect(postInit?.method).toBe('POST')
    expect(new Headers(postInit?.headers).get('X-CSRF-Token')).toBe('test-csrf-token')
  })

  it('does not fetch the CSRF cookie again when it is already present', async () => {
    document.cookie = 'csrf_token=already-here; path=/'
    const fetchMock = mockApi(() => ({ status: 204 }))

    await api.post('/auth/logout')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(new Headers(fetchMock.mock.calls[0][1]?.headers).get('X-CSRF-Token')).toBe('already-here')
  })

  it('returns undefined for 204 responses', async () => {
    mockApi(() => ({ status: 204 }))
    await expect(api.post('/auth/logout')).resolves.toBeUndefined()
  })

  it('turns a detail string into an ApiError', async () => {
    mockApi(() => ({ status: 404, body: { detail: 'User not found' } }))

    const error = await api.get('/users/9').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(404)
    expect((error as ApiError).message).toBe('User not found')
  })

  it('maps 422 field errors and shows the generic form message', () => {
    const error = normalizeError(422, {
      detail: 'Request validation failed',
      errors: [
        { field: 'email', message: 'Enter a valid email address.' },
        { field: 'items.0.quantity', message: 'Input should be greater than 0' },
      ],
    })

    expect(error.message).toBe('Please check the highlighted fields.')
    expect(error.fieldErrors).toEqual({
      email: 'Enter a valid email address.',
      'items.0.quantity': 'Input should be greater than 0',
    })
  })

  it('falls back to a readable message for unknown error bodies', () => {
    expect(normalizeError(500, 'oops').message).toBe('The server ran into a problem. Please try again.')
    expect(normalizeError(403, null).message).toBe('You do not have permission to do that.')
  })

  it('reports network failures as status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))

    const error = await apiRequest('GET', '/health').catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(0)
  })

  it('calls the unauthorized handler on 401', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    mockApi(() => ({ status: 401, body: { detail: 'Invalid or expired token' } }))

    await expect(api.get('/users')).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('does not treat a failed login as an expired session', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    mockApi(() => ({ status: 401, body: { detail: 'Invalid email or password' } }))

    await expect(api.post('/auth/login', { email: 'a@b.co', password: 'x' })).rejects.toThrow(
      'Invalid email or password',
    )
    expect(handler).not.toHaveBeenCalled()
  })

  it('reads only the cookie that was asked for', () => {
    document.cookie = 'other=1; path=/'
    document.cookie = 'csrf_token=xyz; path=/'

    expect(readCookie('csrf_token')).toBe('xyz')
    expect(readCookie('missing')).toBeUndefined()
  })
})
