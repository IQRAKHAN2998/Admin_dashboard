/**
 * Password policy shared by the admin form and the profile page. Mirrors validate_password_strength in
 * backend/app/schemas/admin.py, so the form rejects what the server would reject.
 */
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_BYTES = 72

/** Returns the problem with a password, or undefined when it meets the policy. */
export function passwordProblem(value: string): string | undefined {
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  }
  if (new TextEncoder().encode(value).length > PASSWORD_MAX_BYTES) {
    return `Password must be at most ${PASSWORD_MAX_BYTES} bytes.`
  }
  if (!/\p{L}/u.test(value) || !/\p{Nd}/u.test(value)) {
    return 'Password must contain at least one letter and one digit.'
  }
  return undefined
}
