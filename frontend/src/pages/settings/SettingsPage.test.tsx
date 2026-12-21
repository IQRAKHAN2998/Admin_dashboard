import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { createTestQueryClient, renderApp } from '../../test/renderApp'
import type { AdminRole } from '../../types/api'

const SAVED = { display_timezone: 'Asia/Karachi', default_currency: 'PKR', low_stock_threshold: 5 }

interface SettingsServerOptions {
  /** Role of the signed-in admin. Defaults to super admin, the only role that may open this page. */
  role?: AdminRole
  get?: ApiResult
  patch?: ApiResult
}

/** Signed-in admin with the saved settings. Every request is recorded by the fetch mock. */
function settingsServer(options: SettingsServerOptions = {}) {
  return mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') {
      return { status: 200, body: { ...adminFixture(options.role ?? 'super_admin'), role: options.role ?? 'super_admin' } }
    }
    if (method === 'GET' && path === '/settings') return options.get ?? { status: 200, body: SAVED }
    if (method === 'PATCH' && path === '/settings') {
      return options.patch ?? { status: 200, body: { ...SAVED, ...(body as object) } }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
}

type FetchMock = ReturnType<typeof settingsServer>

/** JSON body of the first PATCH /settings request, or undefined when none was sent. */
function savedChanges(fetchMock: FetchMock): unknown {
  const call = fetchMock.mock.calls.find(([input, init]) => String(input) === '/api/settings' && init?.method === 'PATCH')
  return call ? JSON.parse(String(call[1]?.body)) : undefined
}

function settingsRequestCount(fetchMock: FetchMock): number {
  return fetchMock.mock.calls.filter(([input]) => String(input).startsWith('/api/settings')).length
}

/** Leave every request to the given path prefix unanswered, so the loading state stays on screen. */
function holdRequestsTo(prefix: string) {
  const answer = globalThis.fetch
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).startsWith(prefix) ? new Promise<Response>(() => {}) : answer(input, init),
  )
}

describe('System settings form', () => {
  it('shows the saved values in the form', async () => {
    settingsServer()
    renderApp('/dashboard/settings')

    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument()
    // The heading renders before the settings load, so wait for the form controls as well.
    expect(await screen.findByRole('combobox', { name: 'Display timezone' })).toHaveValue('Asia/Karachi')
    expect(screen.getByRole('combobox', { name: 'Default currency' })).toHaveValue('PKR')
    expect(screen.getByRole('textbox', { name: 'Low-stock threshold' })).toHaveValue('5')
  })

  it('keeps Save disabled until a value changes', async () => {
    settingsServer()
    renderApp('/dashboard/settings')

    await screen.findByLabelText('Low-stock threshold')
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled()
  })

  it('saves only the field that changed and confirms the save', async () => {
    const fetchMock = settingsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/settings')

    const threshold = await screen.findByLabelText('Low-stock threshold')
    await user.clear(threshold)
    await user.type(threshold, '12')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Settings saved.')).toBeInTheDocument()
    expect(savedChanges(fetchMock)).toEqual({ low_stock_threshold: 12 })
  })

  it('saves a timezone change', async () => {
    const fetchMock = settingsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/settings')

    await user.selectOptions(await screen.findByLabelText('Display timezone'), 'UTC')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    await waitFor(() => expect(savedChanges(fetchMock)).toEqual({ display_timezone: 'UTC' }))
  })

  it('does not send a threshold that is not a whole number', async () => {
    const fetchMock = settingsServer()
    const user = userEvent.setup()
    renderApp('/dashboard/settings')

    await user.selectOptions(await screen.findByLabelText('Display timezone'), 'UTC')
    const threshold = screen.getByLabelText('Low-stock threshold')
    await user.clear(threshold)
    await user.type(threshold, 'abc')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Enter a whole number, 0 or more.')).toBeInTheDocument()
    expect(savedChanges(fetchMock)).toBeUndefined()
  })

  it('shows the server message next to the field it belongs to', async () => {
    settingsServer({
      patch: {
        status: 422,
        body: {
          detail: 'Request validation failed',
          errors: [{ field: 'low_stock_threshold', message: 'Threshold is too high' }],
        },
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/settings')

    const threshold = await screen.findByLabelText('Low-stock threshold')
    await user.clear(threshold)
    await user.type(threshold, '9999')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByText('Threshold is too high')).toBeInTheDocument()
    expect(screen.getByLabelText('Low-stock threshold')).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows the server message above the buttons when the save fails', async () => {
    settingsServer({ patch: { status: 500 } })
    const user = userEvent.setup()
    renderApp('/dashboard/settings')

    const threshold = await screen.findByLabelText('Low-stock threshold')
    await user.clear(threshold)
    await user.type(threshold, '7')
    await user.click(screen.getByRole('button', { name: 'Save settings' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The server ran into a problem. Please try again.')
  })
})

describe('Settings loading and errors', () => {
  it('shows a loading state while the settings are loading', async () => {
    settingsServer()
    holdRequestsTo('/api/settings')
    renderApp('/dashboard/settings')

    expect(await screen.findByRole('status', { name: 'Loading settings' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Low-stock threshold')).not.toBeInTheDocument()
  })

  it('shows the server message when the settings cannot be loaded', async () => {
    settingsServer({ get: { status: 500 } })
    renderApp('/dashboard/settings', createTestQueryClient())

    expect(await screen.findByRole('alert')).toHaveTextContent('The server ran into a problem. Please try again.')
    expect(screen.queryByLabelText('Low-stock threshold')).not.toBeInTheDocument()
  })
})

describe('Settings access', () => {
  it.each(['admin', 'viewer'] as const)('never requests the settings for %s', async (role) => {
    const fetchMock = settingsServer({ role })
    renderApp('/dashboard/settings')

    expect(await screen.findByRole('heading', { name: 'Access restricted' })).toBeInTheDocument()
    expect(settingsRequestCount(fetchMock)).toBe(0)
    expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name: 'Settings' })).toBeNull()
  })
})
