import { describe, expect, it } from 'vitest'
import { fromMinorUnits, paymentPosition, toMinorUnits, validatePaymentAmount } from './amounts'
import type { Transaction } from './types'

function payment(amount: string, status: Transaction['status']): Transaction {
  return {
    id: 1,
    order_id: 5,
    amount,
    payment_method: 'card',
    status,
    created_at: '2026-12-17T10:00:00Z',
  }
}

describe('toMinorUnits and fromMinorUnits', () => {
  it('converts decimal strings to whole hundredths without floating-point error', () => {
    expect(toMinorUnits('0.1')).toBe(10)
    expect(toMinorUnits('1250.50')).toBe(125050)
    expect(toMinorUnits('12')).toBe(1200)
  })

  it('returns null for text that is not a plain decimal', () => {
    expect(toMinorUnits('12.345')).toBeNull()
    expect(toMinorUnits('abc')).toBeNull()
  })

  it('formats hundredths back to two decimals', () => {
    expect(fromMinorUnits(125050)).toBe('1250.50')
    expect(fromMinorUnits(5)).toBe('0.05')
  })
})

describe('paymentPosition', () => {
  it('uses the balance from the API and subtracts only pending payments for the amount still payable', () => {
    const position = paymentPosition('25.00', [
      payment('10.00', 'pending'),
      payment('5.00', 'succeeded'),
      payment('2.00', 'failed'),
    ])

    expect(position.balanceDueMinor).toBe(2500)
    expect(position.pendingMinor).toBe(1000)
    expect(position.amountStillPayableMinor).toBe(1500)
  })
})

describe('validatePaymentAmount', () => {
  const stillPayable = 1500

  it('asks for an amount when the field is empty', () => {
    expect(validatePaymentAmount('', 'succeeded', stillPayable)).toBe('Enter the payment amount.')
  })

  it('rejects zero and amounts with more than two decimals', () => {
    expect(validatePaymentAmount('0', 'succeeded', stillPayable)).toBe('Amount must be greater than zero.')
    expect(validatePaymentAmount('1.234', 'succeeded', stillPayable)).toMatch(/up to two decimals/)
  })

  it('accepts an amount equal to the amount still payable', () => {
    expect(validatePaymentAmount('15.00', 'succeeded', stillPayable)).toBeUndefined()
  })

  it('rejects an amount above the amount still payable, including pending payments', () => {
    expect(validatePaymentAmount('15.01', 'pending', stillPayable)).toBe(
      'This is more than the amount still payable (PKR 15.00).',
    )
  })

  it('does not cap failed payments', () => {
    expect(validatePaymentAmount('99999.00', 'failed', stillPayable)).toBeUndefined()
  })
})
