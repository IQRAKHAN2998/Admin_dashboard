import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { isAllowed } from '../../lib/roles'
import type { AdminRole } from '../../types/api'
import { EmptyState } from '../ui/EmptyState'
import { Spinner } from '../ui/Spinner'

/** Sends anonymous visitors to /login and remembers the page they asked for. */
export function RequireAuth() {
  const { admin, status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Checking your session" />
      </div>
    )
  }

  if (!admin) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />
  }

  return <Outlet />
}

interface RoleGateProps {
  roles: readonly AdminRole[]
  children: ReactNode
}

/** Shows its children only to the listed roles. The API enforces the same rules on every request. */
export function RoleGate({ roles, children }: RoleGateProps) {
  const { admin } = useAuth()

  if (!isAllowed(admin?.role, roles)) {
    return <EmptyState title="Access restricted" description="Your role does not include this section." />
  }

  return <>{children}</>
}
