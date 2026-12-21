import { MutationObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ApiError, normalizeError } from './api'
import { GENERIC_ERROR_MESSAGE } from './errors'
import { TOAST_ON_ERROR, createQueryClient } from './queryClient'
import { getToasts, toast } from './toast'

beforeEach(() => {
  toast.clear()
})

afterEach(() => {
  toast.clear()
})

/** Run a mutation that fails with the given error, the way a page would, and wait for it to settle. */
async function failWith(error: unknown, meta?: Record<string, unknown>): Promise<void> {
  const observer = new MutationObserver(createQueryClient(), {
    mutationFn: () => Promise.reject(error),
    meta,
  })
  await observer.mutate().catch(() => undefined)
}

describe('mutation error toasts', () => {
  it('shows the error message as a toast when the mutation opts in', async () => {
    await failWith(new ApiError(409, 'This customer has orders.'), TOAST_ON_ERROR)

    expect(getToasts()).toMatchObject([{ kind: 'error', message: 'This customer has orders.' }])
  })

  it('shows the generic message for an unexpected error', async () => {
    await failWith(new TypeError('x is undefined'), TOAST_ON_ERROR)

    expect(getToasts()).toMatchObject([{ kind: 'error', message: GENERIC_ERROR_MESSAGE }])
  })

  it('toasts a network failure', async () => {
    await failWith(new ApiError(0, 'Could not reach the server.'), TOAST_ON_ERROR)

    expect(getToasts()).toMatchObject([{ message: 'Could not reach the server.' }])
  })

  it('shows nothing when the mutation does not opt in, because the page shows its own error', async () => {
    await failWith(new ApiError(500, 'The server ran into a problem.'))
    await failWith(new ApiError(500, 'The server ran into a problem.'), { toastOnError: false })

    expect(getToasts()).toHaveLength(0)
  })

  it('shows nothing for a 401, which the session handler deals with', async () => {
    await failWith(new ApiError(401, 'Your session has ended.'), TOAST_ON_ERROR)

    expect(getToasts()).toHaveLength(0)
  })

  it('shows nothing for field errors, which the form shows next to its inputs', async () => {
    const fieldError = normalizeError(422, { errors: [{ field: 'email', message: 'Email is already in use.' }] })

    await failWith(fieldError, TOAST_ON_ERROR)

    expect(getToasts()).toHaveLength(0)
  })

  it('shows nothing when the mutation succeeds', async () => {
    const observer = new MutationObserver(createQueryClient(), {
      mutationFn: () => Promise.resolve('ok'),
      meta: TOAST_ON_ERROR,
    })

    await observer.mutate()

    expect(getToasts()).toHaveLength(0)
  })
})
