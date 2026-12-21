import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Input } from '../components/ui/Input'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { GENERIC_ERROR_MESSAGE } from '../lib/errors'
import { useDocumentTitle } from '../lib/documentTitle'

export interface LoginValues {
  email: string
  password: string
}

export type LoginErrors = Partial<Record<keyof LoginValues, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Client-side checks run before the request is sent. The server still validates everything. */
export function validateLogin(values: LoginValues): LoginErrors {
  const errors: LoginErrors = {}
  const email = values.email.trim()
  if (!email) {
    errors.email = 'Enter your email address.'
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address, such as name@example.com.'
  }
  if (!values.password) {
    errors.password = 'Enter your password.'
  }
  return errors
}

/** Only allow redirects back inside the dashboard, never to another site. */
export function redirectTarget(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from
  return typeof from === 'string' && from.startsWith('/dashboard') ? from : '/dashboard'
}

type HealthState = 'checking' | 'ok' | 'error'

function useBackendHealth(): HealthState {
  const [health, setHealth] = useState<HealthState>('checking')

  useEffect(() => {
    let active = true
    api
      .get('/health')
      .then(() => {
        if (active) setHealth('ok')
      })
      .catch(() => {
        if (active) setHealth('error')
      })
    return () => {
      active = false
    }
  }, [])

  return health
}

const HEALTH_STYLES: Record<HealthState, string> = {
  checking: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  ok: 'bg-green-100 text-green-800 dark:bg-green-500/20 dark:text-green-200',
  error: 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200',
}

const HEALTH_TEXT: Record<HealthState, string> = {
  checking: 'Checking backend...',
  ok: 'Backend is running',
  error: 'Backend is unreachable',
}

export function LoginPage() {
  useDocumentTitle('Sign in')
  const { status, sessionNotice, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const health = useBackendHealth()

  const [values, setValues] = useState<LoginValues>({ email: '', password: '' })
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'authenticated') {
    return <Navigate to={redirectTarget(location.state)} replace />
  }

  function updateField(field: keyof LoginValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const errors = validateLogin(values)
    setFieldErrors(errors)
    setFormError(null)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      await login(values.email.trim(), values.password)
      navigate(redirectTarget(location.state), { replace: true })
    } catch (error) {
      setSubmitting(false)
      if (error instanceof ApiError) {
        const serverErrors: LoginErrors = {}
        if (error.fieldErrors.email) serverErrors.email = error.fieldErrors.email
        if (error.fieldErrors.password) serverErrors.password = error.fieldErrors.password
        setFieldErrors(serverErrors)
        setFormError(error.message)
      } else {
        setFormError(GENERIC_ERROR_MESSAGE)
      }
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6 dark:bg-gray-950">
      <div className="w-full max-w-md space-y-4">
        <Card>
          <div className="space-y-6">
            <div className="space-y-1 text-center">
              <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Sign in</h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">Use your admin account to continue.</p>
            </div>

            {sessionNotice && (
              <p aria-live="polite" className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                {sessionNotice}
              </p>
            )}
            {formError && (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
                {formError}
              </p>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <Input
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                value={values.email}
                onChange={(event) => updateField('email', event.target.value)}
                error={fieldErrors.email}
              />
              <Input
                label="Password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={values.password}
                onChange={(event) => updateField('password', event.target.value)}
                error={fieldErrors.password}
              />
              <Button type="submit" className="w-full" loading={submitting}>
                Sign in
              </Button>
            </form>
          </div>
        </Card>

        <div className={`rounded-lg px-4 py-2 text-center text-sm font-medium ${HEALTH_STYLES[health]}`}>
          {HEALTH_TEXT[health]}
        </div>
      </div>
    </main>
  )
}
