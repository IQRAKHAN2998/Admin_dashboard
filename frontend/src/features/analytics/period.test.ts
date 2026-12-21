import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RANGE_DAYS,
  MAX_RANGE_DAYS,
  defaultRange,
  formatPeriodLabel,
  inclusiveDayCount,
  karachiToday,
  shiftDays,
  validateRange,
} from './period'

describe('karachiToday', () => {
  it('uses the Asia/Karachi calendar day, not the UTC day', () => {
    // 20:00 UTC on 18 Dec is 01:00 on 19 Dec in Karachi.
    expect(karachiToday(new Date('2026-12-18T20:00:00Z'))).toBe('2026-12-19')
  })

  it('stays on the same day while Karachi is still before midnight', () => {
    // 18:00 UTC on 18 Dec is 23:00 on 18 Dec in Karachi.
    expect(karachiToday(new Date('2026-12-18T18:00:00Z'))).toBe('2026-12-18')
  })
})

describe('shiftDays and defaultRange', () => {
  it('moves whole days across month and year boundaries', () => {
    expect(shiftDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('makes the default range the last 30 days including today', () => {
    expect(DEFAULT_RANGE_DAYS).toBe(30)
    expect(defaultRange('2026-12-18')).toEqual({ dateFrom: '2026-11-19', dateTo: '2026-12-18' })
    expect(inclusiveDayCount('2026-11-19', '2026-12-18')).toBe(30)
  })
})

describe('validateRange', () => {
  it('accepts a single-day range', () => {
    expect(validateRange('2026-12-10', '2026-12-10')).toBeUndefined()
  })

  it('asks for both dates when one is missing', () => {
    expect(validateRange('', '2026-12-10')).toBe('Choose a start date.')
    expect(validateRange('2026-12-10', '')).toBe('Choose an end date.')
  })

  it('rejects an end date before the start date', () => {
    expect(validateRange('2026-12-10', '2026-12-09')).toBe('The end date must be on or after the start date.')
  })

  it('accepts exactly the maximum range and rejects one day more', () => {
    expect(MAX_RANGE_DAYS).toBe(366)
    expect(validateRange('2025-01-01', '2026-01-01')).toBeUndefined()
    expect(validateRange('2025-01-01', '2026-01-02')).toBe('The date range can be at most 366 days.')
  })
})

describe('formatPeriodLabel', () => {
  it('labels days, weeks, and months without shifting the calendar date', () => {
    expect(formatPeriodLabel('2026-12-07', 'day')).toContain('7')
    expect(formatPeriodLabel('2026-12-07', 'day')).toContain('Dec')
    expect(formatPeriodLabel('2026-12-07', 'week')).toMatch(/^Week of .*7/)
    expect(formatPeriodLabel('2026-12-01', 'month')).toContain('Dec')
    expect(formatPeriodLabel('2026-12-01', 'month')).toContain('2026')
  })
})
