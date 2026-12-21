import { Button } from './Button'

interface ErrorStateProps {
  /** What went wrong, in plain words. Server messages are passed through when they are safe to show. */
  message: string
  /** Retries the failed request. When omitted, no retry button is shown. */
  onRetry?: () => void
  /** True while the retry is running, so the button shows its busy state and cannot be pressed twice. */
  retrying?: boolean
  className?: string
}

/** Error message for a failed load, with an optional retry. role="alert" so screen readers announce it at once. */
export function ErrorState({ message, onRetry, retrying = false, className = '' }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200 ${className}`}
    >
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry} loading={retrying}>
          Try again
        </Button>
      )}
    </div>
  )
}
