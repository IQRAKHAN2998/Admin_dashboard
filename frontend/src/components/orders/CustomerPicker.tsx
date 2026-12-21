import { useState } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { ErrorState } from '../ui/ErrorState'
import { useUserList } from '../../features/users/useUsers'

export interface CustomerChoice {
  id: number
  name: string
}

interface CustomerPickerProps {
  label: string
  selected: CustomerChoice | null
  onSelect: (customer: CustomerChoice) => void
  onClear: () => void
  /** Only active customers can place orders. */
  activeOnly?: boolean
}

/** Search the customer list and pick one. Used for the order filter and for the create-order form. */
export function CustomerPicker({ label, selected, onSelect, onClear, activeOnly = false }: CustomerPickerProps) {
  const [search, setSearch] = useState('')
  const customers = useUserList({ search, status: activeOnly ? 'active' : 'all', page: 1 })
  const results = customers.data?.items ?? []

  return (
    <div className="space-y-2">
      <p className="block text-sm font-medium text-gray-700 dark:text-gray-200">{label}</p>

      {selected ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-700">
          <span className="font-medium text-gray-900 dark:text-gray-100">{selected.name}</span>
          <Button variant="ghost" onClick={onClear}>
            Clear
          </Button>
        </div>
      ) : (
        <>
          <Input
            label="Search by name or email"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {customers.isError && (
            <ErrorState
              message="Customers could not be loaded."
              onRetry={() => void customers.refetch()}
              retrying={customers.isRefetching}
            />
          )}
          {results.length > 0 && (
            <ul className="max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
              {results.map((user) => (
                <li key={user.id}>
                  <button
                    type="button"
                    onClick={() => onSelect({ id: user.id, name: user.name })}
                    className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <span className="font-medium text-gray-900 dark:text-gray-100">{user.name}</span>{' '}
                    <span className="text-gray-500 dark:text-gray-400">{user.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!customers.isPending && !customers.isError && results.length === 0 && (
            <p className="text-sm text-gray-500 dark:text-gray-400">No matching customers.</p>
          )}
        </>
      )}
    </div>
  )
}
