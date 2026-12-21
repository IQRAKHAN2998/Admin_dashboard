import { formatMoney } from '../../lib/money'
import type { RecordablePaymentStatus, Transaction, TransactionStatus } from './types'

/** A plain decimal from the API: digits with at most two decimals. */
const DECIMAL_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/
/** What the payment form accepts: up to 10 whole digits (backend NUMERIC(12, 2)) and two decimals. */
const PAYMENT_AMOUNT_PATTERN = /^\d{1,10}(\.\d{1,2})?$/

/**
 * Converts a decimal amount such as "1250.5" to whole hundredths (1250.50 -> 125050).
 * Integer arithmetic on hundredths avoids floating-point rounding. Returns null when the text is not a plain decimal.
 */
export function toMinorUnits(amount: string): number | null {
  const match = DECIMAL_PATTERN.exec(amount.trim())
  if (!match) return null
  const whole = Number(match[1])
  const fraction = Number((match[2] ?? '').padEnd(2, '0'))
  return whole * 100 + fraction
}

/** Converts whole hundredths back to a two-decimal string, for example 125050 -> "1250.50". */
export function fromMinorUnits(minor: number): string {
  const sign = minor < 0 ? '-' : ''
  const absolute = Math.abs(minor)
  const whole = Math.floor(absolute / 100)
  const fraction = absolute % 100
  return `${sign}${whole}.${String(fraction).padStart(2, '0')}`
}

/**
 * Total of every payment with the given status, in hundredths.
 * API amounts are always valid decimals. An unreadable amount counts as zero here and is never shown as a total.
 */
export function sumTransactionsMinor(transactions: readonly Transaction[], status: TransactionStatus): number {
  return transactions.reduce((total, transaction) => {
    if (transaction.status !== status) return total
    return total + (toMinorUnits(transaction.amount) ?? 0)
  }, 0)
}

export interface PaymentPosition {
  /** Order balance from the API. Counts succeeded payments only. */
  balanceDueMinor: number
  /** Sum of pending payments. These do not reduce the balance due. */
  pendingMinor: number
  /** Balance due minus pending payments. Matches the backend cap: succeeded + pending + new payment <= total. */
  amountStillPayableMinor: number
}

export function paymentPosition(balanceDue: string, transactions: readonly Transaction[]): PaymentPosition {
  const balanceDueMinor = toMinorUnits(balanceDue) ?? 0
  const pendingMinor = sumTransactionsMinor(transactions, 'pending')
  return {
    balanceDueMinor,
    pendingMinor,
    amountStillPayableMinor: balanceDueMinor - pendingMinor,
  }
}

/**
 * Checks a payment amount before it is sent. Returns the message to show, or undefined when the amount is valid.
 * Failed payments do not count toward the balance, so they are not capped. The server still makes the final check.
 */
export function validatePaymentAmount(
  input: string,
  status: RecordablePaymentStatus,
  amountStillPayableMinor: number,
): string | undefined {
  const value = input.trim()
  if (!value) return 'Enter the payment amount.'
  if (!PAYMENT_AMOUNT_PATTERN.test(value)) return 'Enter an amount with up to two decimals, such as 500.00.'

  const minor = toMinorUnits(value)
  if (minor === null || minor <= 0) return 'Amount must be greater than zero.'

  if (status !== 'failed' && minor > amountStillPayableMinor) {
    return `This is more than the amount still payable (${formatMoney(fromMinorUnits(amountStillPayableMinor))}).`
  }
  return undefined
}
