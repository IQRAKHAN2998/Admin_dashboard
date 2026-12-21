import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Modal } from '../../components/ui/Modal'
import { Spinner } from '../../components/ui/Spinner'
import { UserForm } from '../../components/users/UserForm'
import { UserOrderTable } from '../../components/users/UserOrderTable'
import { UserStatusBadge } from '../../components/users/UserStatusBadge'
import { formatDateTime } from '../../features/overview/formatters'
import { formValuesFromUser, toUserPayload } from '../../features/users/types'
import { useDeleteUser, useUpdateUser, useUser, useUserOrders } from '../../features/users/useUsers'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import { ErrorState } from '../../components/ui/ErrorState'

const NOT_FOUND_MESSAGE = 'This customer could not be found.'
const LOAD_FAILED_MESSAGE = 'The customer could not be loaded. Please try again.'

/** Checks the id from the URL before any data is requested. */
export function UserDetailPage() {
  const { userId } = useParams()
  const id = Number(userId)
  if (!Number.isInteger(id) || id <= 0) {
    return <EmptyState title="Customer not found" description={NOT_FOUND_MESSAGE} />
  }
  return <CustomerDetail userId={id} />
}

function CustomerDetail({ userId }: { userId: number }) {
  const navigate = useNavigate()
  const { admin, displayTimezone } = useAuth()
  const userQuery = useUser(userId)
  useDocumentTitle(userQuery.data?.name ?? 'Customer')
  const [ordersPage, setOrdersPage] = useState(1)
  const ordersQuery = useUserOrders(userId, ordersPage)
  const updateUser = useUpdateUser(userId)
  const deleteUser = useDeleteUser(userId)
  const [editing, setEditing] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const writable = canWrite(admin?.role)
  const canDelete = admin?.role === 'super_admin'

  if (userQuery.isError) {
    const notFound = userQuery.error instanceof ApiError && userQuery.error.status === 404
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState
          message={notFound ? NOT_FOUND_MESSAGE : LOAD_FAILED_MESSAGE}
          onRetry={notFound ? undefined : () => void userQuery.refetch()}
          retrying={userQuery.isRefetching}
        />
      </div>
    )
  }

  const user = userQuery.data
  if (!user) {
    return (
      <div className="flex justify-center py-16">
        <Spinner label="Loading customer" />
      </div>
    )
  }

  const isBlocked = user.status === 'blocked'

  async function changeStatus(status: 'active' | 'blocked') {
    setActionError(null)
    try {
      await updateUser.mutateAsync({ status })
    } catch (error) {
      setActionError(messageFor(error))
    }
  }

  function openDeleteDialog() {
    setDeleteError(null)
    setDeleteOpen(true)
  }

  function closeDeleteDialog() {
    setDeleteOpen(false)
    setDeleteError(null)
  }

  async function handleDelete() {
    setDeleteError(null)
    try {
      await deleteUser.mutateAsync()
      navigate('/dashboard/users', { replace: true, state: { focusAfterDelete: true } })
    } catch (error) {
      // A 409 means the customer has orders. The server message explains why and what to do instead.
      setDeleteError(messageFor(error))
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <BackLink />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{user.name}</h1>
            <UserStatusBadge status={user.status} />
          </div>

          {writable && !editing && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button
                variant="secondary"
                loading={updateUser.isPending}
                onClick={() => changeStatus(isBlocked ? 'active' : 'blocked')}
              >
                {isBlocked ? 'Unblock customer' : 'Block customer'}
              </Button>
              {canDelete && (
                <Button variant="danger" onClick={openDeleteDialog}>
                  Delete customer
                </Button>
              )}
            </div>
          )}
        </div>

        {actionError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {actionError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card title="Customer profile" className="lg:col-span-1">
          {editing ? (
            <UserForm
              mode="edit"
              initialValues={formValuesFromUser(user)}
              submitLabel="Save changes"
              onSubmit={async (values) => {
                await updateUser.mutateAsync(toUserPayload(values))
                setEditing(false)
              }}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Email</dt>
                <dd className="mt-1 text-gray-900 dark:text-gray-100">{user.email}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Phone</dt>
                <dd className="mt-1 text-gray-900 dark:text-gray-100">{user.phone ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Created</dt>
                <dd className="mt-1 text-gray-900 dark:text-gray-100">{formatDateTime(user.created_at, displayTimezone)}</dd>
              </div>
            </dl>
          )}
        </Card>

        <Card title="Order history" className="min-w-0 lg:col-span-2">
          <UserOrderTable
            orders={ordersQuery.data?.items ?? []}
            total={ordersQuery.data?.total ?? 0}
            page={ordersPage}
            isLoading={ordersQuery.isPending}
            error={ordersQuery.isError ? LOAD_FAILED_MESSAGE : undefined}
            onRetry={() => void ordersQuery.refetch()}
            retrying={ordersQuery.isRefetching}
            onPageChange={setOrdersPage}
          />
        </Card>
      </div>

      <Modal
        open={deleteOpen}
        title="Delete customer?"
        onClose={closeDeleteDialog}
        footer={
          <>
            <Button variant="secondary" onClick={closeDeleteDialog} disabled={deleteUser.isPending}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleteUser.isPending} onClick={handleDelete}>
              Delete
            </Button>
          </>
        }
      >
        <p>{`Delete ${user.name}? This cannot be undone.`}</p>
        <p className="mt-2">Customers with existing orders cannot be deleted. Block the account instead.</p>
        {deleteError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {deleteError}
          </p>
        )}
      </Modal>
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/dashboard/users" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
      ← Back to customers
    </Link>
  )
}
