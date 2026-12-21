import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { useChangePassword, useUpdateDisplayName } from '../../features/profile/useProfile'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { passwordProblem } from '../../lib/password'
import { ROLE_LABELS } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'

const NAME_MAX_LENGTH = 100

/** The signed-in admin's own account: read-only details, display name, and password change. */
export function ProfilePage() {
  useDocumentTitle('Profile')
  const { admin } = useAuth()
  if (!admin) return null

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Profile</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">Manage your own account.</p>
      </div>

      <Card title="Account" description="Your sign-in email and role.">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <dt className="text-sm text-gray-500 dark:text-gray-400">Email</dt>
            <dd className="break-all text-sm font-medium text-gray-900 dark:text-gray-100">{admin.email}</dd>
          </div>
          <div className="space-y-1">
            <dt className="text-sm text-gray-500 dark:text-gray-400">Role</dt>
            <dd className="text-sm font-medium text-gray-900 dark:text-gray-100">{ROLE_LABELS[admin.role]}</dd>
          </div>
        </dl>
      </Card>

      <DisplayNameCard currentName={admin.name} />
      <PasswordCard />
    </div>
  )
}

interface DisplayNameCardProps {
  currentName: string
}

function DisplayNameCard({ currentName }: DisplayNameCardProps) {
  const updateName = useUpdateDisplayName()
  const [name, setName] = useState(currentName)
  const [clientError, setClientError] = useState<string | undefined>(undefined)

  const trimmed = name.trim()
  const unchanged = trimmed === currentName

  const serverError = updateName.error instanceof ApiError ? updateName.error.fieldErrors.name : undefined
  const formError = updateName.error && !serverError ? messageFor(updateName.error) : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!trimmed) {
      setClientError('Enter a display name.')
      return
    }
    if (trimmed.length > NAME_MAX_LENGTH) {
      setClientError(`Name must be at most ${NAME_MAX_LENGTH} characters.`)
      return
    }
    setClientError(undefined)
    updateName.mutate(trimmed)
  }

  return (
    <Card title="Display name" description="This name is shown in the top bar.">
      <form aria-label="Display name form" onSubmit={submit} noValidate className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {formError}
          </p>
        )}
        <Input
          label="Display name"
          value={name}
          error={clientError ?? serverError}
          onChange={(event) => {
            setName(event.target.value)
            setClientError(undefined)
            updateName.reset()
          }}
        />
        {updateName.isSuccess && unchanged && !updateName.isPending && (
          <p role="status" className="text-sm text-green-700 dark:text-green-400">
            Name saved.
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" loading={updateName.isPending} disabled={unchanged}>
            Save name
          </Button>
        </div>
      </form>
    </Card>
  )
}

type PasswordField = 'current' | 'next' | 'confirm'

interface PasswordValues {
  current: string
  next: string
  confirm: string
}

const EMPTY_PASSWORDS: PasswordValues = { current: '', next: '', confirm: '' }

function PasswordCard() {
  const changePassword = useChangePassword()
  const [values, setValues] = useState<PasswordValues>(EMPTY_PASSWORDS)
  const [clientErrors, setClientErrors] = useState<Partial<Record<PasswordField, string>>>({})
  const [changed, setChanged] = useState(false)

  const serverErrors: Record<string, string> = changePassword.error instanceof ApiError ? changePassword.error.fieldErrors : {}
  const serverFieldErrors: Partial<Record<PasswordField, string>> = {
    current: serverErrors.current_password,
    next: serverErrors.new_password,
  }
  const hasServerFieldErrors = Object.keys(serverErrors).length > 0
  const formError = changePassword.error && !hasServerFieldErrors ? messageFor(changePassword.error) : undefined

  function edit(field: PasswordField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setClientErrors({})
    setChanged(false)
    changePassword.reset()
  }

  function validate(): Partial<Record<PasswordField, string>> {
    const errors: Partial<Record<PasswordField, string>> = {}
    if (!values.current) errors.current = 'Enter your current password.'
    const problem = passwordProblem(values.next)
    if (problem) {
      errors.next = problem
    } else if (values.next === values.current) {
      errors.next = 'New password must be different from the current password.'
    }
    if (values.confirm !== values.next) errors.confirm = 'Passwords do not match.'
    return errors
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const errors = validate()
    setClientErrors(errors)
    if (Object.keys(errors).length > 0) return
    changePassword.mutate(
      { current_password: values.current, new_password: values.next },
      {
        onSuccess: () => {
          setValues(EMPTY_PASSWORDS)
          setChanged(true)
        },
      },
    )
  }

  return (
    <Card title="Change password" description="Enter your current password, then choose a new one.">
      <form aria-label="Change password form" onSubmit={submit} noValidate className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {formError}
          </p>
        )}
        <Input
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={values.current}
          error={clientErrors.current ?? serverFieldErrors.current}
          onChange={(event) => edit('current', event.target.value)}
        />
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          value={values.next}
          error={clientErrors.next ?? serverFieldErrors.next}
          hint="At least 8 characters, with a letter and a digit."
          onChange={(event) => edit('next', event.target.value)}
        />
        <Input
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={values.confirm}
          error={clientErrors.confirm}
          onChange={(event) => edit('confirm', event.target.value)}
        />
        {changed && (
          <p role="status" className="text-sm text-green-700 dark:text-green-400">
            Password changed. Your other sessions have been signed out.
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" loading={changePassword.isPending}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  )
}
