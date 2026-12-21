import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { Select } from '../ui/Select'
import { ApiError } from '../../lib/api'
import { GENERIC_ERROR_MESSAGE } from '../../lib/errors'
import { USER_STATUSES, USER_STATUS_LABELS, type UserFormValues, type UserStatus } from '../../features/users/types'

export type UserFormErrors = Partial<Record<keyof UserFormValues, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_PATTERN = /^[0-9+\-() ]*$/
const NAME_MAX = 100
const PHONE_MAX = 30

/** Client-side checks that mirror the backend rules. The server still validates everything. */
export function validateUserForm(values: UserFormValues): UserFormErrors {
  const errors: UserFormErrors = {}

  const name = values.name.trim()
  if (!name) {
    errors.name = "Enter the customer's name."
  } else if (name.length > NAME_MAX) {
    errors.name = `Name must be ${NAME_MAX} characters or fewer.`
  }

  const email = values.email.trim()
  if (!email) {
    errors.email = 'Enter an email address.'
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address, such as name@example.com.'
  }

  const phone = values.phone.trim()
  if (phone.length > PHONE_MAX) {
    errors.phone = `Phone must be ${PHONE_MAX} characters or fewer.`
  } else if (!PHONE_PATTERN.test(phone)) {
    errors.phone = "Phone may contain only digits, spaces, '+', '-', '(' and ')'."
  }

  if (!USER_STATUSES.includes(values.status)) {
    errors.status = 'Choose a status.'
  }

  return errors
}

const STATUS_OPTIONS = USER_STATUSES.map((status: UserStatus) => ({
  value: status,
  label: USER_STATUS_LABELS[status],
}))

interface UserFormProps {
  mode: 'create' | 'edit'
  initialValues: UserFormValues
  submitLabel: string
  /** Called with valid values. Rejects with an ApiError when the server refuses the change. */
  onSubmit: (values: UserFormValues) => Promise<void>
  onCancel?: () => void
}

export function UserForm({ mode, initialValues, submitLabel, onSubmit, onCancel }: UserFormProps) {
  const [values, setValues] = useState<UserFormValues>(initialValues)
  const [fieldErrors, setFieldErrors] = useState<UserFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function updateField<K extends keyof UserFormValues>(field: K, value: UserFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const errors = validateUserForm(values)
    setFieldErrors(errors)
    setFormError(null)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      await onSubmit(values)
    } catch (error) {
      setSubmitting(false)
      if (error instanceof ApiError) {
        const serverErrors: UserFormErrors = {}
        for (const field of ['name', 'email', 'phone', 'status'] as const) {
          if (error.fieldErrors[field]) serverErrors[field] = error.fieldErrors[field]
        }
        setFieldErrors(serverErrors)
        setFormError(error.message)
      } else {
        setFormError(GENERIC_ERROR_MESSAGE)
      }
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={mode === 'create' ? 'New customer' : 'Edit customer'}
      className="space-y-4"
    >
      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {formError}
        </p>
      )}

      <Input
        label="Name"
        name="name"
        autoComplete="off"
        value={values.name}
        onChange={(event) => updateField('name', event.target.value)}
        error={fieldErrors.name}
      />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="off"
        value={values.email}
        onChange={(event) => updateField('email', event.target.value)}
        error={fieldErrors.email}
      />
      <Input
        label="Phone"
        name="phone"
        autoComplete="off"
        hint="Optional. Digits, spaces, +, -, ( and )."
        value={values.phone}
        onChange={(event) => updateField('phone', event.target.value)}
        error={fieldErrors.phone}
      />
      <Select
        label="Status"
        name="status"
        options={STATUS_OPTIONS}
        value={values.status}
        onChange={(event) => updateField('status', event.target.value as UserStatus)}
        error={fieldErrors.status}
      />

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
