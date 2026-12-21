import { ApiError } from './api'

/** Shown when something fails that is not an ApiError, so internal error text never reaches the screen. */
export const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.'

/** Message to show for a failed request. ApiError messages are already safe to display. */
export function messageFor(error: unknown): string {
  return error instanceof ApiError ? error.message : GENERIC_ERROR_MESSAGE
}

/** True when the server rejected specific form fields (a 422 with per-field messages). */
export function hasFieldErrors(error: unknown): boolean {
  return error instanceof ApiError && Object.keys(error.fieldErrors).length > 0
}

/**
 * Whether a failure should be shown as a toast.
 * - A 401 is handled by the session handler, which returns the person to the sign-in page.
 * - Field errors belong next to the inputs they describe, so the form shows them.
 * Everything else (network failure, 403, 404, 409, 5xx, unexpected errors) is worth a toast.
 */
export function shouldToast(error: unknown): boolean {
  if (error instanceof ApiError && error.status === 401) return false
  return !hasFieldErrors(error)
}
