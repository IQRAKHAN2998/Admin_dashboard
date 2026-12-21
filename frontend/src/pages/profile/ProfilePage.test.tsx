import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { adminFixture, healthy, mockApi, type ApiResult } from '../../test/mockApi'
import { renderApp } from '../../test/renderApp'
import type { AdminRole } from '../../types/api'

interface RecordedCall {
  method: string
  path: string
  body: unknown
}

interface ProfileServerOptions {
  role?: AdminRole
  name?: string
  nameChange?: ApiResult
  passwordChange?: ApiResult
}

/** Signed-in admin on the profile page. Every request after sign-in is recorded for assertions. */
function profileServer(options: ProfileServerOptions = {}) {
  const calls: RecordedCall[] = []
  let current = adminFixture(options.role ?? 'admin', {
    name: options.name ?? 'Ada Lovelace',
    email: 'ada@example.com',
  })

  mockApi(({ method, path, body }) => {
    if (path === '/health') return healthy()
    if (method === 'GET' && path === '/auth/me') return { status: 200, body: current }
    calls.push({ method, path, body })

    if (method === 'PATCH' && path === '/auth/me') {
      if (options.nameChange) return options.nameChange
      current = { ...current, name: (body as { name: string }).name }
      return { status: 200, body: current }
    }
    if (method === 'POST' && path === '/auth/change-password') {
      return options.passwordChange ?? { status: 204 }
    }
    return { status: 404, body: { detail: 'Not found' } }
  })
  return calls
}

type Typist = ReturnType<typeof userEvent.setup>

async function fillPasswordForm(user: Typist, values: { current: string; next: string; confirm: string }) {
  await user.type(await screen.findByLabelText('Current password'), values.current)
  await user.type(screen.getByLabelText('New password'), values.next)
  await user.type(screen.getByLabelText('Confirm new password'), values.confirm)
}

describe('Profile page', () => {
  it('shows the account details and the current display name', async () => {
    profileServer()
    renderApp('/dashboard/profile')

    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument()
    expect(screen.getByLabelText('Display name')).toHaveValue('Ada Lovelace')
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('Admin', { selector: 'dd' })).toBeInTheDocument()
  })

  it('keeps Save name disabled until the name changes', async () => {
    profileServer()
    renderApp('/dashboard/profile')

    await screen.findByLabelText('Display name')
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled()
  })

  it('saves a new display name, trimmed, and shows it in the top bar', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    const name = await screen.findByLabelText('Display name')
    await user.clear(name)
    await user.type(name, '  Ada King  ')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    await waitFor(() => expect(calls.find((call) => call.method === 'PATCH')?.body).toEqual({ name: 'Ada King' }))
    expect(await screen.findByText('Name saved.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ada King' })).toBeInTheDocument()
  })

  it('rejects a blank display name without contacting the server', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    const name = await screen.findByLabelText('Display name')
    await user.clear(name)
    await user.type(name, '   ')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    expect(await screen.findByText('Enter a display name.')).toBeInTheDocument()
    expect(calls.some((call) => call.method === 'PATCH')).toBe(false)
  })

  it('shows the server message when the display name is rejected', async () => {
    profileServer({
      nameChange: {
        status: 422,
        body: { detail: 'Request validation failed', errors: [{ field: 'name', message: 'Name must not be blank' }] },
      },
    })
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    const name = await screen.findByLabelText('Display name')
    await user.type(name, ' x')
    await user.click(screen.getByRole('button', { name: 'Save name' }))

    expect(await screen.findByText('Name must not be blank')).toBeInTheDocument()
  })

  it('does not send a password change when the new passwords do not match', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    await fillPasswordForm(user, { current: 'old-pass-1', next: 'new-pass-2', confirm: 'new-pass-3' })
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/auth/change-password')).toBe(false)
  })

  it('rejects a new password that is the same as the current one', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    await fillPasswordForm(user, { current: 'old-pass-1', next: 'old-pass-1', confirm: 'old-pass-1' })
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('New password must be different from the current password.')).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/auth/change-password')).toBe(false)
  })

  it('rejects a new password that breaks the shared password policy', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    await fillPasswordForm(user, { current: 'old-pass-1', next: 'nodigitshere', confirm: 'nodigitshere' })
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Password must contain at least one letter and one digit.')).toBeInTheDocument()
    expect(calls.some((call) => call.path === '/auth/change-password')).toBe(false)
  })

  it('shows the server message when the current password is wrong', async () => {
    profileServer({ passwordChange: { status: 400, body: { detail: 'Current password is incorrect' } } })
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    await fillPasswordForm(user, { current: 'wrong-old-1', next: 'brand-new-2', confirm: 'brand-new-2' })
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect')
  })

  it('changes the password, clears the fields, and says other sessions were signed out', async () => {
    const calls = profileServer()
    const user = userEvent.setup()
    renderApp('/dashboard/profile')

    await fillPasswordForm(user, { current: 'old-pass-1', next: 'brand-new-2', confirm: 'brand-new-2' })
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText('Password changed. Your other sessions have been signed out.')).toBeInTheDocument()
    expect(calls.find((call) => call.path === '/auth/change-password')?.body).toEqual({
      current_password: 'old-pass-1',
      new_password: 'brand-new-2',
    })
    expect(screen.getByLabelText('Current password')).toHaveValue('')
    expect(screen.getByLabelText('New password')).toHaveValue('')
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('')
  })
})
