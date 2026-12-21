import { describe, expect, it } from 'vitest'
import { ApiError, normalizeError } from './api'
import { GENERIC_ERROR_MESSAGE, hasFieldErrors, messageFor, shouldToast } from './errors'

const FIELD_ERROR_BODY = { detail: 'Validation failed', errors: [{ field: 'email', message: 'Email is already in use.' }] }

describe('messageFor', () => {
  it('returns the message of an ApiError', () => {
    expect(messageFor(new ApiError(409, 'This customer has orders.'))).toBe('This customer has orders.')
  })

  it('returns the generic message for errors that are not ApiErrors, without leaking their text', () => {
    expect(messageFor(new Error('TypeError: x is undefined'))).toBe(GENERIC_ERROR_MESSAGE)
    expect(messageFor('boom')).toBe(GENERIC_ERROR_MESSAGE)
    expect(messageFor(null)).toBe(GENERIC_ERROR_MESSAGE)
    expect(messageFor(undefined)).toBe(GENERIC_ERROR_MESSAGE)
  })
})

describe('hasFieldErrors', () => {
  it('is true for a 422 that names fields', () => {
    expect(hasFieldErrors(normalizeError(422, FIELD_ERROR_BODY))).toBe(true)
  })

  it('is false for an ApiError without field errors', () => {
    expect(hasFieldErrors(new ApiError(500, 'The server ran into a problem.'))).toBe(false)
    expect(hasFieldErrors(normalizeError(422, { detail: 'Bad request' }))).toBe(false)
  })

  it('is false for anything that is not an ApiError', () => {
    expect(hasFieldErrors(new Error('x'))).toBe(false)
    expect(hasFieldErrors(undefined)).toBe(false)
  })
})

describe('shouldToast', () => {
  it('does not toast a 401, because the session handler returns the person to sign-in', () => {
    expect(shouldToast(new ApiError(401, 'Your session has ended.'))).toBe(false)
  })

  it('does not toast field errors, because the form shows them next to the inputs', () => {
    expect(shouldToast(normalizeError(422, FIELD_ERROR_BODY))).toBe(false)
  })

  it.each([
    ['network failure', new ApiError(0, 'Could not reach the server.')],
    ['forbidden', new ApiError(403, 'You do not have permission to do that.')],
    ['not found', new ApiError(404, 'That item could not be found.')],
    ['conflict', new ApiError(409, 'This conflicts with existing data.')],
    ['server error', new ApiError(500, 'The server ran into a problem.')],
    ['422 without field errors', normalizeError(422, { detail: 'Bad request' })],
    ['unexpected error', new Error('x')],
    ['non-error value', 'boom'],
  ])('toasts a %s', (_name, error) => {
    expect(shouldToast(error)).toBe(true)
  })
})
