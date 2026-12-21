import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import { UserStatusBadge } from '../../components/users/UserStatusBadge'
import { formatDateTime } from '../../features/overview/formatters'
import { USER_STATUSES, USER_STATUS_LABELS, type User } from '../../features/users/types'
import { PAGE_SIZE, useUserList, type UserListFilters } from '../../features/users/useUsers'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import { pageParam, readChoice, readPage, useClampPage, useSyncedText, useUrlParams } from '../../lib/urlState'

const LOAD_FAILED_MESSAGE = 'The customers could not be loaded. Please try again.'

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  ...USER_STATUSES.map((status) => ({ value: status, label: USER_STATUS_LABELS[status] })),
]

const buildColumns = (timeZone: string): Column<User>[] => [
  {
    key: 'name',
    header: 'Name',
    render: (user) => (
      <Link to={`/dashboard/users/${user.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
        {user.name}
      </Link>
    ),
  },
  { key: 'email', header: 'Email', render: (user) => user.email },
  { key: 'phone', header: 'Phone', render: (user) => user.phone ?? '—' },
  { key: 'status', header: 'Status', render: (user) => <UserStatusBadge status={user.status} /> },
  { key: 'created', header: 'Created', render: (user) => formatDateTime(user.created_at, timeZone) },
]

/** Customer list. Search, status, and page live in the URL (?q=&status=&page=), so they survive a reload and work with Back and Forward. */
export function UsersPage() {
  useDocumentTitle('Users')
  const { admin, displayTimezone } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  const { searchParams, update } = useUrlParams()
  const filters: UserListFilters = {
    search: searchParams.get('q') ?? '',
    status: readChoice(searchParams, 'status', USER_STATUSES, 'all'),
    page: readPage(searchParams),
  }
  const usersQuery = useUserList(filters)
  // Typing replaces the history entry and returns to page 1, so Back skips keystrokes.
  const [searchText, setSearchText] = useSyncedText(filters.search, (value) =>
    update({ q: value || null, page: null }, { replace: true }),
  )
  useClampPage({
    page: filters.page,
    total: usersQuery.data?.total,
    pageSize: PAGE_SIZE,
    ready: usersQuery.isSuccess && !usersQuery.isPlaceholderData,
    onClamp: (lastPage) => update({ page: pageParam(lastPage) }, { replace: true }),
  })

  // After a delete, the detail page sends focusAfterDelete. Put focus on the first row's name link,
  // or on New customer when the list is empty, instead of losing it to the page body.
  useEffect(() => {
    const state = location.state as { focusAfterDelete?: boolean } | null
    if (!state?.focusAfterDelete || usersQuery.isPending) return
    const root = pageRef.current
    const target =
      root?.querySelector<HTMLElement>('tbody a') ??
      Array.from(root?.querySelectorAll<HTMLElement>('button') ?? []).find((button) => button.textContent?.trim() === 'New customer')
    target?.focus()
    navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, usersQuery.isPending, navigate])

  const hasFilters = filters.search.trim() !== '' || filters.status !== 'all'
  let errorMessage: string | undefined
  if (usersQuery.isError) {
    errorMessage = usersQuery.error instanceof ApiError ? usersQuery.error.message : LOAD_FAILED_MESSAGE
  }

  return (
    <div ref={pageRef} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Users</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Find customers, review their orders, and manage their accounts.</p>
        </div>
        {canWrite(admin?.role) && <Button onClick={() => navigate('/dashboard/users/new')}>New customer</Button>}
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Input
          label="Search by name or email"
          type="search"
          autoComplete="off"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          label="Status"
          options={STATUS_FILTER_OPTIONS}
          value={filters.status}
          onChange={(event) => update({ status: event.target.value === 'all' ? null : event.target.value, page: null })}
        />
      </div>

      <PaginatedTable
        columns={buildColumns(displayTimezone)}
        rows={usersQuery.data?.items ?? []}
        getRowKey={(user) => user.id}
        total={usersQuery.data?.total ?? 0}
        page={filters.page}
        pageSize={PAGE_SIZE}
        onPageChange={(page) => update({ page: pageParam(page) })}
        isLoading={usersQuery.isPending}
        loadingLabel="Loading customers"
        onRetry={() => void usersQuery.refetch()}
        retrying={usersQuery.isRefetching}
        error={errorMessage}
        emptyTitle="No customers found"
        emptyDescription={hasFilters ? 'Try a different search or status.' : 'Add the first customer to get started.'}
      />
    </div>
  )
}
