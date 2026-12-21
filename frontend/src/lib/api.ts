import type { ErrorBody } from '../types/api'

/**
 * Requests go to /api/*. The Vite dev proxy strips the prefix before forwarding to the backend.
 * Authentication uses the HttpOnly session cookie, so no token is ever stored or read by JavaScript.
 */
export const API_BASE = '/api'
export const CSRF_COOKIE_NAME = 'csrf_token'
export const CSRF_HEADER_NAME = 'X-CSRF-Token'

const NETWORK_MESSAGE = 'Could not reach the server. Check your connection and try again.'
const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Failed request with a message that is safe to show to the user. */
export class ApiError extends Error {
  readonly status: number
  /** Per-field messages for form inputs, keyed by field name (empty unless the server sent them). */
  readonly fieldErrors: Record<string, string>

  constructor(status: number, message: string, fieldErrors: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fieldErrors = fieldErrors
  }
}

export function fallbackMessage(status: number): string {
  if (status === 0) return NETWORK_MESSAGE
  if (status === 401) return 'Your session has ended. Please sign in again.'
  if (status === 403) return 'You do not have permission to do that.'
  if (status === 404) return 'That item could not be found.'
  if (status === 409) return 'This conflicts with existing data.'
  if (status === 422) return 'Please check the highlighted fields.'
  if (status >= 500) return 'The server ran into a problem. Please try again.'
  return 'The request could not be completed.'
}

/** Turn any backend error body into an ApiError with a readable message and field errors. */
export function normalizeError(status: number, body: unknown): ApiError {
  const data: ErrorBody = typeof body === 'object' && body !== null ? (body as ErrorBody) : {}
  const fieldErrors: Record<string, string> = {}

  if (Array.isArray(data.errors)) {
    for (const entry of data.errors) {
      if (typeof entry.field === 'string' && typeof entry.message === 'string' && !(entry.field in fieldErrors)) {
        fieldErrors[entry.field] = entry.message
      }
    }
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0
  const detail = typeof data.detail === 'string' ? data.detail : undefined
  const message = status === 422 && hasFieldErrors ? fallbackMessage(422) : (detail ?? fallbackMessage(status))
  return new ApiError(status, message, fieldErrors)
}

type UnauthorizedHandler = () => void
let unauthorizedHandler: UnauthorizedHandler | null = null

/** Registered by AuthProvider. Called whenever the server answers 401 (except on login). */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

/** Read a cookie that JavaScript is allowed to see (the CSRF cookie). HttpOnly cookies are invisible here. */
export function readCookie(name: string): string | undefined {
  const prefix = `${name}=`
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
  return match === undefined ? undefined : decodeURIComponent(match.slice(prefix.length))
}

/**
 * Unsafe requests need the CSRF cookie. If it is missing (first visit, or after logout), fetch it first.
 * GET /auth/csrf is a safe request, so this cannot recurse.
 */
async function ensureCsrfToken(): Promise<string | undefined> {
  let token = readCookie(CSRF_COOKIE_NAME)
  if (!token) {
    await apiRequest<void>('GET', '/auth/csrf')
    token = readCookie(CSRF_COOKIE_NAME)
  }
  return token
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

export interface RequestOptions {
  body?: unknown
  signal?: AbortSignal
}

export async function apiRequest<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: string | undefined
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.body)
  }
  if (UNSAFE_METHODS.has(method)) {
    const csrfToken = await ensureCsrfToken()
    if (csrfToken) headers[CSRF_HEADER_NAME] = csrfToken
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body,
      credentials: 'same-origin',
      signal: options.signal,
    })
  } catch {
    throw new ApiError(0, NETWORK_MESSAGE)
  }

  const data = response.status === 204 ? undefined : await parseBody(response)
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/login')) {
      unauthorizedHandler?.()
    }
    throw normalizeError(response.status, data)
  }
  return data as T
}

export const api = {
  get: <T = unknown>(path: string, options?: RequestOptions) => apiRequest<T>('GET', path, options),
  post: <T = unknown>(path: string, body?: unknown) => apiRequest<T>('POST', path, { body }),
  patch: <T = unknown>(path: string, body?: unknown) => apiRequest<T>('PATCH', path, { body }),
  delete: <T = unknown>(path: string) => apiRequest<T>('DELETE', path),
}
