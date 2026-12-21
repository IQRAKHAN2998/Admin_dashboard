import { describe, expect, it } from 'vitest'
import { formatMoney } from './money'

describe('formatMoney', () => {
  it('shows PKR with two decimals and thousands separators', () => {
    expect(formatMoney('1250.5')).toBe('PKR 1,250.50')
    expect(formatMoney('850')).toBe('PKR 850.00')
    expect(formatMoney('12345678.90')).toBe('PKR 12,345,678.90')
  })

  it('accepts numbers as well as decimal strings', () => {
    expect(formatMoney(3.5)).toBe('PKR 3.50')
  })

  it('returns the original text when the value is not a number', () => {
    expect(formatMoney('abc')).toBe('PKR abc')
  })
})
