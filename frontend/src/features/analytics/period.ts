import type { AnalyticsFilters, AnalyticsGrouping } from './types'

/** Reports use Asia/Karachi calendar days. Pakistan has a fixed UTC+05:00 offset with no daylight saving time. */
export const REPORT_TIMEZONE = 'Asia/Karachi'
export const DEFAULT_RANGE_DAYS = 30
export const MAX_RANGE_DAYS = 366

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const MS_PER_DAY = 24 * 60 * 60 * 1000

/** Today's calendar date in Asia/Karachi, as YYYY-MM-DD. */
export function karachiToday(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: REPORT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: 'year' | 'month' | 'day') => parts.find((entry) => entry.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** Adds whole days to a YYYY-MM-DD date. Uses UTC arithmetic, so daylight saving never shifts the result. */
export function shiftDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** The default range: the last DEFAULT_RANGE_DAYS calendar days, ending on the given day (inclusive). */
export function defaultRange(today: string): Pick<AnalyticsFilters, 'dateFrom' | 'dateTo'> {
  return { dateFrom: shiftDays(today, -(DEFAULT_RANGE_DAYS - 1)), dateTo: today }
}

/** Number of calendar days from dateFrom to dateTo, counting both ends. */
export function inclusiveDayCount(dateFrom: string, dateTo: string): number {
  return Math.round((Date.parse(`${dateTo}T00:00:00Z`) - Date.parse(`${dateFrom}T00:00:00Z`)) / MS_PER_DAY) + 1
}

/** Returns the message to show for an invalid range, or undefined when the range can be requested. */
export function validateRange(dateFrom: string, dateTo: string): string | undefined {
  if (!dateFrom) return 'Choose a start date.'
  if (!dateTo) return 'Choose an end date.'
  if (!ISO_DATE.test(dateFrom) || !ISO_DATE.test(dateTo)) return 'Enter a valid date.'
  if (dateTo < dateFrom) return 'The end date must be on or after the start date.'
  if (inclusiveDayCount(dateFrom, dateTo) > MAX_RANGE_DAYS) {
    return `The date range can be at most ${MAX_RANGE_DAYS} days.`
  }
  return undefined
}

/** Short label for a period on a chart. The period start is a calendar date, so it is formatted in UTC to avoid shifting. */
export function formatPeriodLabel(periodStart: string, grouping: AnalyticsGrouping): string {
  const date = new Date(`${periodStart}T00:00:00Z`)
  if (grouping === 'month') {
    return date.toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' })
  }
  const label = date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
  return grouping === 'week' ? `Week of ${label}` : label
}
