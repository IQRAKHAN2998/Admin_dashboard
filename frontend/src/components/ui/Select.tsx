import { forwardRef, useId, type SelectHTMLAttributes } from 'react'

export interface SelectOption {
  value: string
  label: string
}

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label: string
  /** Keeps the label for screen readers only. Use it when the surrounding layout already names the control. */
  hideLabel?: boolean
  options: readonly SelectOption[]
  error?: string
  hint?: string
}

/** Native select with the same label, error, and hint wiring as Input. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hideLabel = false, options, error, hint, id, className = '', ...rest },
  ref,
) {
  const generatedId = useId()
  const selectId = id ?? generatedId
  const messageId = `${selectId}-message`
  const message = error ?? hint
  const borderClass = error
    ? 'border-red-500 focus-visible:ring-red-500'
    : 'border-gray-300 focus-visible:ring-indigo-500 dark:border-gray-700'

  return (
    <div className="space-y-1">
      <label
        htmlFor={selectId}
        className={hideLabel ? 'sr-only' : 'block text-sm font-medium text-gray-700 dark:text-gray-200'}
      >
        {label}
      </label>
      <select
        id={selectId}
        ref={ref}
        aria-invalid={error ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        className={`block w-full rounded-lg border bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:outline-none focus-visible:ring-2 dark:bg-gray-900 dark:text-gray-100 ${borderClass} ${className}`}
        {...rest}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {message && (
        <p id={messageId} className={error ? 'text-sm text-red-600 dark:text-red-400' : 'text-xs text-gray-500 dark:text-gray-400'}>
          {message}
        </p>
      )}
    </div>
  )
})
