import { vi } from 'vitest'
import type { Admin, AdminRole } from '../types/api'

export interface ApiCall {
  method: string
  /** Path without the /api prefix, for example "/auth/me". */
  path: string
  body: unknown
  headers: Headers
}

export interface ApiResult {
  status: number
  body?: unknown
}

export type ApiHandler = (call: ApiCall) => ApiResult

/**
 * Replace window.fetch with a handler that answers API calls. Returns the mock for assertions.
 * GET /auth/csrf is answered here for every test, as the real backend does: it sets the CSRF cookie.
 */
export function mockApi(handler: ApiHandler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input).replace(/^\/api/, '')
    const method = (init?.method ?? 'GET').toUpperCase()

    if (method === 'GET' && path === '/auth/csrf') {
      if (!document.cookie.includes('csrf_token=')) {
        document.cookie = 'csrf_token=test-csrf-token; path=/'
      }
      return new Response(null, { status: 204 })
    }

    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined
    const result = handler({ method, path, body, headers: new Headers(init?.headers) })

    if (result.status === 204) return new Response(null, { status: 204 })
    return new Response(JSON.stringify(result.body ?? {}), {
      status: result.status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

export function adminFixture(role: AdminRole, overrides: Partial<Admin> = {}): Admin {
  return {
    id: 1,
    name: 'Test Admin',
    email: 'admin@example.com',
    role,
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

/** Health check that every page makes on load. */
export function healthy(): ApiResult {
  return { status: 200, body: { status: 'ok' } }
}
