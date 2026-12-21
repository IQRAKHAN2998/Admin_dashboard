import { Link } from 'react-router-dom'
import { canManageAdmins, canWrite } from '../../lib/roles'
import type { AdminRole } from '../../types/api'

const LINK_CLASSES =
  'inline-flex items-center justify-center rounded-lg bg-white px-4 py-2 text-sm font-medium text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:bg-gray-800 dark:text-gray-100 dark:ring-gray-700 dark:hover:bg-gray-700'

interface QuickAction {
  to: string
  label: string
}

/** Links offered to the signed-in admin. Viewers see only the read-only links. */
export function quickActionsFor(role: AdminRole | undefined): QuickAction[] {
  const actions: QuickAction[] = [
    { to: '/dashboard/orders', label: 'View orders' },
    { to: '/dashboard/products', label: 'View products' },
    { to: '/dashboard/notifications', label: 'View notifications' },
  ]
  if (canWrite(role)) {
    actions.push({ to: '/dashboard/users', label: 'Manage customers' })
  }
  if (canManageAdmins(role)) {
    actions.push({ to: '/dashboard/admins', label: 'Manage admins' })
  }
  return actions
}

interface QuickActionsProps {
  role: AdminRole | undefined
}

export function QuickActions({ role }: QuickActionsProps) {
  return (
    <section aria-label="Quick actions" className="space-y-3">
      <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Quick actions</h2>
      <div className="flex flex-wrap gap-3">
        {quickActionsFor(role).map((action) => (
          <Link key={action.to} to={action.to} className={LINK_CLASSES}>
            {action.label}
          </Link>
        ))}
      </div>
      {!canWrite(role) && (
        <p className="text-sm text-gray-500 dark:text-gray-400">Your role has read-only access to business data.</p>
      )}
    </section>
  )
}
