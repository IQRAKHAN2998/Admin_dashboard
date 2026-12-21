import { useState, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import {
  DEFAULT_CURRENCY_OPTIONS,
  DISPLAY_TIMEZONE_OPTIONS,
  useSettings,
  useUpdateSettings,
  type DefaultCurrency,
  type DisplayTimezone,
  type Settings,
  type SettingsChanges,
} from '../../features/settings/useSettings'
import { ApiError } from '../../lib/api'
import { messageFor } from '../../lib/errors'
import { useDocumentTitle } from '../../lib/documentTitle'

const TIMEZONE_CHOICES = DISPLAY_TIMEZONE_OPTIONS.map((value) => ({ value, label: value }))
const CURRENCY_CHOICES = DEFAULT_CURRENCY_OPTIONS.map((value) => ({ value, label: value }))
const WHOLE_NUMBER_MESSAGE = 'Enter a whole number, 0 or more.'

/** Super-admin system settings. Viewers and admins never reach this page (see routes.tsx). */
export function SettingsPage() {
  useDocumentTitle('Settings')
  const settingsQuery = useSettings()
  const update = useUpdateSettings()

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Settings</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">System-wide settings. Only super admins can change them.</p>
      </div>

      {settingsQuery.isPending && (
        <div className="flex justify-center py-16">
          <Spinner label="Loading settings" />
        </div>
      )}

      {settingsQuery.isError && (
        <ErrorState
          message={messageFor(settingsQuery.error)}
          onRetry={() => void settingsQuery.refetch()}
          retrying={settingsQuery.isRefetching}
        />
      )}

      {settingsQuery.data && (
        // Remounting on a new server value resets the form to what was saved.
        <SettingsForm
          key={JSON.stringify(settingsQuery.data)}
          saved={settingsQuery.data}
          isSaving={update.isPending}
          saveError={update.error}
          justSaved={update.isSuccess && !update.isPending}
          onSave={(changes) => update.mutate(changes)}
        />
      )}
    </div>
  )
}

interface SettingsFormProps {
  saved: Settings
  isSaving: boolean
  saveError: unknown
  justSaved: boolean
  onSave: (changes: SettingsChanges) => void
}

function SettingsForm({ saved, isSaving, saveError, justSaved, onSave }: SettingsFormProps) {
  const [timezone, setTimezone] = useState<DisplayTimezone>(saved.display_timezone)
  const [currency, setCurrency] = useState<DefaultCurrency>(saved.default_currency)
  const [threshold, setThreshold] = useState(String(saved.low_stock_threshold))
  const [clientError, setClientError] = useState<string | undefined>(undefined)

  const thresholdIsWhole = /^\d+$/.test(threshold.trim())
  const thresholdError = thresholdIsWhole ? undefined : WHOLE_NUMBER_MESSAGE

  const changes: SettingsChanges = {}
  if (timezone !== saved.display_timezone) changes.display_timezone = timezone
  if (currency !== saved.default_currency) changes.default_currency = currency
  if (thresholdIsWhole && Number(threshold) !== saved.low_stock_threshold) {
    changes.low_stock_threshold = Number(threshold)
  }
  const hasChanges = Object.keys(changes).length > 0

  // Server field errors appear next to the field they belong to; anything else is shown above the buttons.
  const serverErrors: Record<string, string> = saveError instanceof ApiError ? saveError.fieldErrors : {}
  const hasFieldErrors = Object.keys(serverErrors).length > 0
  const serverFormError = saveError && !hasFieldErrors ? messageFor(saveError) : undefined

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (thresholdError) {
      setClientError(thresholdError)
      return
    }
    setClientError(undefined)
    if (hasChanges) onSave(changes)
  }

  return (
    <Card title="System settings" description="Changes apply to everyone who uses this dashboard.">
      <form aria-label="System settings" onSubmit={submit} noValidate className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Display timezone"
            options={TIMEZONE_CHOICES}
            value={timezone}
            error={serverErrors.display_timezone}
            hint="Used to show dates. Reports keep their Asia/Karachi boundaries."
            onChange={(event) => setTimezone(event.target.value as DisplayTimezone)}
          />
          <Select
            label="Default currency"
            options={CURRENCY_CHOICES}
            value={currency}
            error={serverErrors.default_currency}
            onChange={(event) => setCurrency(event.target.value as DefaultCurrency)}
          />
          <Input
            label="Low-stock threshold"
            type="text"
            inputMode="numeric"
            value={threshold}
            error={clientError ?? serverErrors.low_stock_threshold ?? undefined}
            hint="Products with this many units or fewer count as low stock."
            onChange={(event) => {
              setThreshold(event.target.value)
              setClientError(undefined)
            }}
          />
        </div>

        {serverFormError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {serverFormError}
          </p>
        )}
        {justSaved && !hasChanges && (
          <p role="status" className="text-sm text-green-700 dark:text-green-400">
            Settings saved.
          </p>
        )}

        <div className="flex justify-end">
          <Button type="submit" loading={isSaving} disabled={!hasChanges && !isSaving}>
            Save settings
          </Button>
        </div>
      </form>
    </Card>
  )
}
