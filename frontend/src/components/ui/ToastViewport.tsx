import { dismissToast, useToasts, type ToastKind } from '../../lib/toast'

const KIND_STYLES: Record<ToastKind, string> = {
  success:
    'border-green-200 bg-green-50 text-green-800 dark:border-green-500/30 dark:bg-green-950 dark:text-green-200',
  error: 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950 dark:text-red-200',
  info: 'border-gray-200 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100',
}

/**
 * Renders the toast messages in the bottom corner. Mount it once, near the root of the app.
 * The wrapper is always in the page so screen readers pick up messages added later. Errors use role="alert"
 * (announced at once); success and info messages use role="status" (announced politely).
 */
export function ToastViewport() {
  const toasts = useToasts()

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:items-end">
      {toasts.map((item) => (
        <div
          key={item.id}
          role={item.kind === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border px-4 py-3 text-sm shadow-lg ${KIND_STYLES[item.kind]}`}
        >
          <p className="min-w-0 flex-1 break-words">{item.message}</p>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => dismissToast(item.id)}
            className="-mr-1 shrink-0 rounded px-1 text-lg leading-none opacity-70 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
      ))}
    </div>
  )
}
