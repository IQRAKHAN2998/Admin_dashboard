import { Link, useNavigate } from 'react-router-dom'
import { Card } from '../../components/ui/Card'
import { UserForm } from '../../components/users/UserForm'
import { useDocumentTitle } from '../../lib/documentTitle'
import { EMPTY_USER_FORM, toUserPayload } from '../../features/users/types'
import { useCreateUser } from '../../features/users/useUsers'

/** Create a customer. The route is limited to admins and super admins by RoleGate. */
export function NewUserPage() {
  useDocumentTitle('New customer')
  const navigate = useNavigate()
  const createUser = useCreateUser()

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-2">
        <Link to="/dashboard/users" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
          ← Back to customers
        </Link>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">New customer</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">Email must be unique across all customers.</p>
      </div>

      <Card>
        <UserForm
          mode="create"
          initialValues={EMPTY_USER_FORM}
          submitLabel="Create customer"
          onSubmit={async (values) => {
            // Rejects with an ApiError on failure, so UserForm can show the server's field errors.
            const user = await createUser.mutateAsync(toUserPayload(values))
            navigate(`/dashboard/users/${user.id}`)
          }}
          onCancel={() => navigate('/dashboard/users')}
        />
      </Card>
    </div>
  )
}
