import type { APIResponse, BrowserContext } from '@playwright/test'
import { E2E_BASE_URL } from './demo-data'

const API_PREFIX = '/api'
const CSRF_COOKIE_NAME = 'csrf_token'
const CSRF_HEADER_NAME = 'X-CSRF-Token'
type WriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

function apiUrl(path: string): string {
  const suffix = path.startsWith('/') ? path : `/${path}`
  return new URL(`${API_PREFIX}${suffix}`, E2E_BASE_URL).toString()
}

async function readCsrfCookie(context: BrowserContext): Promise<string | undefined> {
  const cookies = await context.cookies(E2E_BASE_URL)
  return cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME)?.value
}

export async function getCsrfToken(context: BrowserContext): Promise<string> {
  let token = await readCsrfCookie(context)
  if (!token) {
    const response = await context.request.get(apiUrl('/auth/csrf'))
    if (!response.ok()) {
      throw new Error(`Could not fetch CSRF token (HTTP ${response.status()}).`)
    }
    token = await readCsrfCookie(context)
  }
  if (!token) throw new Error('The CSRF cookie was not set by /auth/csrf.')
  return token
}

export function apiGet(
  context: BrowserContext,
  path: string,
  params?: Record<string, string | number | boolean>,
): Promise<APIResponse> {
  return context.request.get(apiUrl(path), params ? { params } : undefined)
}

export async function apiWrite(
  context: BrowserContext,
  method: WriteMethod,
  path: string,
  data?: unknown,
): Promise<APIResponse> {
  const csrfToken = await getCsrfToken(context)
  const url = apiUrl(path)
  const options = {
    headers: { [CSRF_HEADER_NAME]: csrfToken },
    ...(data !== undefined ? { data } : {}),
  }
  switch (method) {
    case 'POST': return context.request.post(url, options)
    case 'PUT': return context.request.put(url, options)
    case 'PATCH': return context.request.patch(url, options)
    case 'DELETE': return context.request.delete(url, options)
  }
}

export async function assertOk(response: APIResponse, label: string): Promise<void> {
  if (!response.ok()) throw new Error(`${label} failed (HTTP ${response.status()}).`)
}

export async function getJson<T>(context: BrowserContext, path: string): Promise<T> {
  const response = await apiGet(context, path)
  await assertOk(response, `GET ${path}`)
  return (await response.json()) as T
}
