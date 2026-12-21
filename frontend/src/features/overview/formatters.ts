import { formatMoney } from '../../lib/money'
import { resolveTimeZone } from '../../lib/timezone'

/** Money is shown in PKR with two decimals (see lib/money.ts). */
export function formatAmount(value: string): string {
  return formatMoney(value)
}

/**
 * Date and time. Pass the display timezone from useAuth() so the dashboard shows the saved setting.
 * Without a timezone, or with one the browser does not know, the browser's own zone is used.
 * The locale is always the browser's.
 */
export function formatDateTime(iso: string, timeZone?: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const zone = resolveTimeZone(timeZone)
  return zone ? date.toLocaleString(undefined, { timeZone: zone }) : date.toLocaleString()
}
