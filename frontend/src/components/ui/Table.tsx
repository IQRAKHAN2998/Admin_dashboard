import type { ReactNode } from 'react'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { Spinner } from './Spinner'

export interface Column<T> {
  key: string
  header: string
  render: (row: T) => ReactNode
}

interface PaginatedTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  getRowKey: (row: T) => string | number
  total: number
  page: number
  pageSize: number
  onPageChange: (page: number) => void
  isLoading?: boolean
  /** Visible and announced while rows load, for example "Loading customers". */
  loadingLabel?: string
  error?: string
  /** Retries the failed load. When omitted, the error has no retry button. */
  onRetry?: () => void
  retrying?: boolean
  emptyTitle?: string
  emptyDescription?: string
}

export function PaginatedTable<T>({
  columns,
  rows,
  getRowKey,
  total,
  page,
  pageSize,
  onPageChange,
  isLoading = false,
  loadingLabel = 'Loading rows',
  error,
  onRetry,
  retrying = false,
  emptyTitle = 'Nothing here yet',
  emptyDescription,
}: PaginatedTableProps<T>) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const colSpan = columns.length

  let body: ReactNode
  if (isLoading) {
    body = (
      <tr>
        <td colSpan={colSpan} className="py-10">
          <div className="flex justify-center">
            <Spinner label={loadingLabel} />
          </div>
        </td>
      </tr>
    )
  } else if (error) {
    body = (
      <tr>
        <td colSpan={colSpan} className="p-4">
          <ErrorState message={error} onRetry={onRetry} retrying={retrying} />
        </td>
      </tr>
    )
  } else if (rows.length === 0) {
    body = (
      <tr>
        <td colSpan={colSpan} className="p-4">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </td>
      </tr>
    )
  } else {
    body = rows.map((row) => (
      <tr key={getRowKey(row)} className="hover:bg-gray-50 dark:hover:bg-gray-800/60">
        {columns.map((column) => (
          <td key={column.key} className="whitespace-nowrap px-4 py-3 text-sm text-gray-700 dark:text-gray-300">
            {column.render(row)}
          </td>
        ))}
      </tr>
    ))
  }

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-gray-800/60">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">{body}</tbody>
        </table>
      </div>

      <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-4 text-sm text-gray-600 dark:text-gray-400">
        <span>
          Page {page} of {totalPages} · {total} total
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => onPageChange(page - 1)} disabled={page <= 1 || isLoading}>
            Previous
          </Button>
          <Button
            variant="secondary"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages || isLoading}
          >
            Next
          </Button>
        </div>
      </nav>
    </div>
  )
}
