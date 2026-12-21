/** Every money amount in the dashboard is in Pakistani rupees (decision confirmed for Step 11). */
export const CURRENCY_CODE = 'PKR'

// en-US grouping is fixed so the output is the same in every browser locale.
const AMOUNT_FORMAT = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * Format a money amount as PKR with two decimals, for example "PKR 1,234.50".
 * Amounts arrive from the API as decimal strings. They are converted only for display and never used in arithmetic.
 */
export function formatMoney(value: string | number): string {
  const amount = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(amount)) return `${CURRENCY_CODE} ${value}`
  return `${CURRENCY_CODE} ${AMOUNT_FORMAT.format(amount)}`
}
