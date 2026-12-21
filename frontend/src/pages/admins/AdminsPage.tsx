import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import {
  ADMIN_PAGE_SIZE,
  useAdminList,
  useCreateAdmin,
  useUpdateAdmin,
  type ActiveFilter,
  type AdminFilters,
  type NewAdmin,
} from '../../features/admins/useAdmins'
import { formatDateTime } from '../../features/overview/formatters'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { passwordProblem } from '../../lib/password'
import { ROLE_LABELS } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import {
  pageParam,
  readChoice,
  readPage,
  useClampPage,
  useSyncedText,
  useUrlParams,
  type ParamPatch,
} from '../../lib/urlState'
import type { Admin, AdminRole } from '../../types/api'

const ROLE_OPTIONS: readonly { value: AdminRole; label: string }[] = [
  { value: 'super_admin', label: ROLE_LABELS.super_admin },
  { value: 'admin', label: ROLE_LABELS.admin },
  { value: 'viewer', label: ROLE_LABELS.viewer },
]

const ROLE_FILTER_OPTIONS = [{ value: 'all', label: 'All roles' }, ...ROLE_OPTIONS]
const ROLE_VALUES = ROLE_OPTIONS.map((option) => option.value)
const ACTIVE_VALUES = ['active', 'inactive'] as const

const ACTIVE_FILTER_OPTIONS: readonly { value: ActiveFilter; label: string }[] = [
  { value: 'all', label: 'Active and inactive' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
]

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Super-admin list of admin accounts: filter, change role, activate or deactivate, and create.
 * Filters and page live in the URL (?q=&role=&active=&page=).
 */
export function AdminsPage() {
  useDocumentTitle('Admins')
  const { admin: me, displayTimezone } = useAuth()
  const { searchParams, update } = useUrlParams()
  const filters: AdminFilters = {
    search: searchParams.get('q') ?? '',
    role: readChoice(searchParams, 'role', ROLE_VALUES, 'all'),
    active: readChoice(searchParams, 'active', ACTIVE_VALUES, 'all'),
  }
  const page = readPage(searchParams)
  const [creating, setCreating] = useState(false)
  const listQuery = useAdminList(filters, page)
  const updateAdmin = useUpdateAdmin()
  // Typing replaces the history entry and returns to page 1, so Back skips keystrokes.
  const [searchText, setSearchText] = useSyncedText(filters.search, (value) =>
    update({ q: value || null, page: null }, { replace: true }),
  )
  useClampPage({
    page,
    total: listQuery.data?.total,
    pageSize: ADMIN_PAGE_SIZE,
    ready: listQuery.isSuccess && !listQuery.isPlaceholderData,
    onClamp: (lastPage) => update({ page: pageParam(lastPage) }, { replace: true }),
  })

  // Filters always go back to page 1, so the page never shows an empty out-of-range result.
  function changeFilters(change: Partial<Omit<AdminFilters, 'search'>>) {
    const patch: ParamPatch = { page: null }
    if (change.role !== undefined) patch.role = change.role === 'all' ? null : change.role
    if (change.active !== undefined) patch.active = change.active === 'all' ? null : change.active
    update(patch)
  }

  const columns: Column<Admin>[] = [
    {
      key: 'admin',
      header: 'Admin',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900 dark:text-gray-100">
            {row.name}
            {row.id === me?.id && <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">(you)</span>}
          </p>
          <p className="truncate text-sm text-gray-500 dark:text-gray-400">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) =>
        row.id === me?.id ? (
          <Badge tone="info">{ROLE_LABELS[row.role]}</Badge>
        ) : (
          <div className="w-40">
            <Select
              label={`Role for ${row.name}`}
              hideLabel
              options={ROLE_OPTIONS}
              value={row.role}
              disabled={updateAdmin.isPending}
              onChange={(event) =>
                updateAdmin.mutate({ id: row.id, changes: { role: event.target.value as AdminRole } })
              }
            />
          </div>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (row.is_active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>),
    },
    { key: 'created', header: 'Created', render: (row) => formatDateTime(row.created_at, displayTimezone) },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) =>
        row.id === me?.id ? (
          <span className="text-sm text-gray-500 dark:text-gray-400">Your account</span>
        ) : (
          <Button
            variant="ghost"
            disabled={updateAdmin.isPending}
            aria-label={`${row.is_active ? 'Deactivate' : 'Activate'} ${row.name}`}
            onClick={() => updateAdmin.mutate({ id: row.id, changes: { is_active: !row.is_active } })}
          >
            {row.is_active ? 'Deactivate' : 'Activate'}
          </Button>
        ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Admins</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage who can sign in to the dashboard and what they can do.</p>
        </div>
        <Button onClick={() => setCreating(true)}>New admin</Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Search"
          type="search"
          value={searchText}
          placeholder="Name or email"
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          label="Role"
          options={ROLE_FILTER_OPTIONS}
          value={filters.role}
          onChange={(event) => changeFilters({ role: event.target.value as AdminFilters['role'] })}
        />
        <Select
          label="Status"
          options={ACTIVE_FILTER_OPTIONS}
          value={filters.active}
          onChange={(event) => changeFilters({ active: event.target.value as ActiveFilter })}
        />
      </div>

      {updateAdmin.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {messageFor(updateAdmin.error)}
        </p>
      )}

      <PaginatedTable
        columns={columns}
        rows={listQuery.data?.items ?? []}
        getRowKey={(row) => row.id}
        total={listQuery.data?.total ?? 0}
        page={page}
        pageSize={ADMIN_PAGE_SIZE}
        onPageChange={(next) => update({ page: pageParam(next) })}
        isLoading={listQuery.isPending}
        loadingLabel="Loading admins"
        error={listQuery.isError ? messageFor(listQuery.error) : undefined}
        onRetry={() => void listQuery.refetch()}
        retrying={listQuery.isRefetching}
        emptyTitle="No admins found"
        emptyDescription="Try a different search or filter."
      />

      {creating && <NewAdminDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

const NEW_ADMIN_FORM_ID = 'new-admin-form'

interface NewAdminDialogProps {
  onClose: () => void
}

/** Create an admin with any role. The role defaults to viewer, the least-privileged role. */
function NewAdminDialog({ onClose }: NewAdminDialogProps) {
  const createAdmin = useCreateAdmin()
  const [values, setValues] = useState<NewAdmin>({ name: '', email: '', password: '', role: 'viewer' })
  const [clientErrors, setClientErrors] = useState<Partial<Record<keyof NewAdmin, string>>>({})

  const serverErrors: Record<string, string> = createAdmin.error instanceof ApiError ? createAdmin.error.fieldErrors : {}
  const formError = createAdmin.error && Object.keys(serverErrors).length === 0 ? messageFor(createAdmin.error) : undefined

  function update<K extends keyof NewAdmin>(key: K, value: NewAdmin[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setClientErrors((current) => ({ ...current, [key]: undefined }))
  }

  function validate(): Partial<Record<keyof NewAdmin, string>> {
    const errors: Partial<Record<keyof NewAdmin, string>> = {}
    if (!values.name.trim()) errors.name = 'Enter a name.'
    if (values.name.trim().length > 100) errors.name = 'Name must be at most 100 characters.'
    if (!EMAIL_SHAPE.test(values.email.trim())) errors.email = 'Enter a valid email address.'
    const passwordError = passwordProblem(values.password)
    if (passwordError) errors.password = passwordError
    return errors
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const errors = validate()
    setClientErrors(errors)
    if (Object.keys(errors).length > 0) return
    createAdmin.mutate(
      { ...values, name: values.name.trim(), email: values.email.trim().toLowerCase() },
      { onSuccess: () => onClose() },
    )
  }

  return (
    <Modal
      open
      title="New admin"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={NEW_ADMIN_FORM_ID} loading={createAdmin.isPending}>
            Create admin
          </Button>
        </>
      }
    >
      <form id={NEW_ADMIN_FORM_ID} onSubmit={submit} noValidate className="space-y-4">
        {formError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {formError}
          </p>
        )}
        <Input
          label="Name"
          value={values.name}
          error={clientErrors.name ?? serverErrors.name}
          onChange={(event) => update('name', event.target.value)}
        />
        <Input
          label="Email"
          type="email"
          autoComplete="off"
          value={values.email}
          error={clientErrors.email ?? serverErrors.email}
          onChange={(event) => update('email', event.target.value)}
        />
        <Input
          label="Temporary password"
          type="password"
          autoComplete="new-password"
          value={values.password}
          error={clientErrors.password ?? serverErrors.password}
          hint="At least 8 characters, with a letter and a digit."
          onChange={(event) => update('password', event.target.value)}
        />
        <Select
          label="Role"
          options={ROLE_OPTIONS}
          value={values.role}
          error={serverErrors.role}
          onChange={(event) => update('role', event.target.value as AdminRole)}
        />
      </form>
    </Modal>
  )
}
