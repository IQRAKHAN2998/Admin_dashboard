import { describe, expect, it } from 'vitest'
import { DEFAULT_DISPLAY_TIMEZONE, resolveTimeZone } from './timezone'

describe('resolveTimeZone', () => {
  it('returns a zone the browser knows', () => {
    expect(resolveTimeZone('Asia/Karachi')).toBe('Asia/Karachi')
    expect(resolveTimeZone('UTC')).toBe('UTC')
  })

  it('returns undefined for a missing, empty, or unknown zone', () => {
    expect(resolveTimeZone(undefined)).toBeUndefined()
    expect(resolveTimeZone(null)).toBeUndefined()
    expect(resolveTimeZone('')).toBeUndefined()
    expect(resolveTimeZone('Mars/Olympus')).toBeUndefined()
  })

  it('defaults to Asia/Karachi', () => {
    expect(DEFAULT_DISPLAY_TIMEZONE).toBe('Asia/Karachi')
  })
})
