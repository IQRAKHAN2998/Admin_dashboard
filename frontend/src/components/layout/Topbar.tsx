import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { ROLE_LABELS } from '../../lib/roles'
import { useTheme } from '../../lib/theme'
import type { AdminRole } from '../../types/api'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'
import { NotificationBell } from '../notifications/NotificationBell'

const ROLE_TONES: Record<AdminRole, BadgeTone> = {
  super_admin: 'info',
  admin: 'success',
  viewer: 'neutral',
}

interface TopbarProps {
  onOpenMenu: () => void
}

export function Topbar({ onOpenMenu }: TopbarProps) {
  const { admin, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const [loggingOut, setLoggingOut] = useState(false)

  async function handleLogout() {
    setLoggingOut(true)
    await logout()
  }

  return (
    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-gray-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-gray-800 dark:bg-gray-900/90">
      <Button variant="ghost" className="lg:hidden" onClick={onOpenMenu} aria-label="Open navigation menu">
        Menu
      </Button>
      <div className="flex-1" />
      <NotificationBell />
      <Button variant="ghost" onClick={toggleTheme}>
        {theme === 'dark' ? 'Light mode' : 'Dark mode'}
      </Button>
      {admin && (
        <div className="flex min-w-0 items-center gap-2">
          <NavLink
            to="/dashboard/profile"
            className="max-w-[8rem] truncate text-sm font-medium text-gray-900 hover:underline sm:max-w-xs dark:text-gray-100"
          >
            {admin.name}
          </NavLink>
          <span className="hidden sm:inline-flex">
            <Badge tone={ROLE_TONES[admin.role]}>{ROLE_LABELS[admin.role]}</Badge>
          </span>
        </div>
      )}
      <Button variant="secondary" onClick={handleLogout} loading={loggingOut}>
        Log out
      </Button>
    </header>
  )
}
