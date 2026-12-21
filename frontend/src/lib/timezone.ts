/**
 * Display timezone for dates shown in the dashboard (Phase 4 of Step 16).
 *
 * The saved setting (Step 15) is either UTC or Asia/Karachi, and arrives on the signed-in admin's /auth/me response.
 * Only the timezone is applied. Date and number formats still follow the browser's own locale.
 *
 * Reports keep their Asia/Karachi calendar boundaries (see features/analytics/period.ts). Order-date filters and the
 * "orders today" count stay on the UTC calendar day (see NOTES.md, Phase 4).
 */
export const DEFAULT_DISPLAY_TIMEZONE = 'Asia/Karachi'

/** The timezone when the browser's Intl can use it, otherwise undefined, so the browser's own zone is used. */
export function resolveTimeZone(value: string | undefined | null): string | undefined {
  if (!value) return undefined
  try {
    // Constructing the formatter throws a RangeError for an unknown zone. Formatting once confirms it works.
    new Intl.DateTimeFormat(undefined, { timeZone: value }).format(0)
    return value
  } catch {
    return undefined
  }
}
