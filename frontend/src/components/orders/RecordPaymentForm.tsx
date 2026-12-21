import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { ApiError } from '../../lib/api'
import { messageFor } from '../../lib/errors'
import { formatMoney } from '../../lib/money'
import { fromMinorUnits, validatePaymentAmount } from '../../features/orders/amounts'
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  RECORDABLE_PAYMENT_STATUSES,
  TRANSACTION_STATUS_LABELS,
  type PaymentMethod,
  type RecordablePaymentStatus,
} from '../../features/orders/types'
import { useRecordPayment } from '../../features/orders/useOrders'

const METHOD_OPTIONS = PAYMENT_METHODS.map((method) => ({ value: method, label: PAYMENT_METHOD_LABELS[method] }))
const STATUS_OPTIONS = RECORDABLE_PAYMENT_STATUSES.map((status) => ({
  value: status,
  label: TRANSACTION_STATUS_LABELS[status],
}))

interface RecordPaymentFormProps {
  orderId: number
  /** Balance due minus pending payments, in hundredths. Succeeded and pending payments may not exceed it. */
  amountStillPayableMinor: number
}

export function RecordPaymentForm({ orderId, amountStillPayableMinor }: RecordPaymentFormProps) {
  const recordPayment = useRecordPayment(orderId)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('card')
  const [status, setStatus] = useState<RecordablePaymentStatus>('succeeded')
  const [amountError, setAmountError] = useState<string | undefined>(undefined)
  const [formError, setFormError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSaved(false)

    const clientError = validatePaymentAmount(amount, status, amountStillPayableMinor)
    setAmountError(clientError)
    if (clientError) return

    try {
      await recordPayment.mutateAsync({ amount: amount.trim(), payment_method: method, status })
      setAmount('')
      setAmountError(undefined)
      setSaved(true)
    } catch (error) {
      // The server's own amount message is shown on the amount field. Anything else goes at the top of the form.
      if (error instanceof ApiError && error.fieldErrors.amount) {
        setAmountError(error.fieldErrors.amount)
      } else {
        setFormError(messageFor(error))
      }
    }
  }

  return (
    <form aria-label="Record payment" onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {formError}
        </p>
      )}
      {saved && (
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800 dark:bg-green-500/20 dark:text-green-200">
          Payment recorded.
        </p>
      )}

      <Input
        label="Amount (PKR)"
        inputMode="decimal"
        value={amount}
        error={amountError}
        hint={`Still payable: ${formatMoney(fromMinorUnits(amountStillPayableMinor))}`}
        onChange={(event) => {
          setAmount(event.target.value)
          setSaved(false)
        }}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Payment method"
          options={METHOD_OPTIONS}
          value={method}
          onChange={(event) => setMethod(event.target.value as PaymentMethod)}
        />
        <Select
          label="Payment status"
          options={STATUS_OPTIONS}
          value={status}
          hint="Pending and succeeded payments count toward the order total. Failed payments do not."
          onChange={(event) => setStatus(event.target.value as RecordablePaymentStatus)}
        />
      </div>

      <div className="flex justify-end">
        <Button type="submit" loading={recordPayment.isPending}>
          Record payment
        </Button>
      </div>
    </form>
  )
}
