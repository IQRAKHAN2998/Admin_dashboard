import { describe, expect, it } from 'vitest'
import { formatDateTime } from './formatters'

// 20:00 UTC on 20 December is 01:00 on 21 December in Karachi (UTC+05:00).
const INSTANT = '2026-12-20T20:00:00Z'

// The expected text is built with the same browser locale the code uses, so these tests check the zone,
// not the wording of the date.
describe('formatDateTime', () => {
  it('shows the time in the zone it is given', () => {
    const karachi = new Date(INSTANT).toLocaleString(undefined, { timeZone: 'Asia/Karachi' })
    const utc = new Date(INSTANT).toLocaleString(undefined, { timeZone: 'UTC' })

    expect(formatDateTime(INSTANT, 'Asia/Karachi')).toBe(karachi)
    expect(formatDateTime(INSTANT, 'UTC')).toBe(utc)
    expect(karachi).not.toBe(utc)
  })

  it('uses the browser zone when no timezone is given', () => {
    expect(formatDateTime(INSTANT)).toBe(new Date(INSTANT).toLocaleString())
  })

  it('uses the browser zone for a timezone the browser does not know', () => {
    expect(formatDateTime(INSTANT, 'Mars/Olympus')).toBe(new Date(INSTANT).toLocaleString())
  })

  it('returns the input unchanged when it is not a date', () => {
    expect(formatDateTime('not-a-date', 'Asia/Karachi')).toBe('not-a-date')
  })
})
