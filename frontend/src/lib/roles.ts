import type { AdminRole } from '../types/api'

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super admin',
  admin: 'Admin',
  viewer: 'Viewer',
}

/** Admins and super admins can change business data. Viewers are read-only. */
export function canWrite(role: AdminRole | undefined): boolean {
  return role === 'super_admin' || role === 'admin'
}

/** Only super admins manage other admin accounts (and, later, delete records). */
export function canManageAdmins(role: AdminRole | undefined): boolean {
  return role === 'super_admin'
}

/** True when the role is in the allowed list. With no list, any signed-in admin is allowed. */
export function isAllowed(role: AdminRole | undefined, allowed?: readonly AdminRole[]): boolean {
  if (role === undefined) return false
  return allowed === undefined || allowed.includes(role)
}

export interface NavItem {
  to: string
  label: string
  roles?: readonly AdminRole[]
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/dashboard', label: 'Overview' },
  { to: '/dashboard/users', label: 'Users' },
  { to: '/dashboard/products', label: 'Products' },
  { to: '/dashboard/orders', label: 'Orders' },
  { to: '/dashboard/analytics', label: 'Analytics' },
  { to: '/dashboard/notifications', label: 'Notifications' },
  { to: '/dashboard/admins', label: 'Admins', roles: ['super_admin'] },
  { to: '/dashboard/settings', label: 'Settings', roles: ['super_admin'] },
]

export function visibleNavItems(role: AdminRole | undefined): NavItem[] {
  return NAV_ITEMS.filter((item) => isAllowed(role, item.roles))
}
