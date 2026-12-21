import { useState } from 'react'
import { Outlet } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

/** Shell for every /dashboard page: sidebar, topbar, and the page itself. */
export function AppLayout() {
  const { admin } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="flex min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-indigo-700 focus:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus:bg-gray-900 dark:focus:text-indigo-300"
      >
        Skip to main content
      </a>
      <Sidebar role={admin?.role} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onOpenMenu={() => setDrawerOpen(true)} />
        <main id="main-content" tabIndex={-1} className="flex-1 p-4 focus:outline-none sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
