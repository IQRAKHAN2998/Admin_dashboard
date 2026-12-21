import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../lib/documentTitle'

export function NotFoundPage() {
  useDocumentTitle('Page not found')
  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 p-6 dark:bg-gray-950">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-300">404</p>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Page not found</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          The page you are looking for does not exist or has moved.
        </p>
        <Link
          to="/dashboard"
          className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          Go to dashboard
        </Link>
      </div>
    </main>
  )
}
