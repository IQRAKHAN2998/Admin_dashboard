import { useEffect, useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { visibleNavItems } from '../../lib/roles'
import type { AdminRole } from '../../types/api'

interface SidebarProps {
  role: AdminRole | undefined
  open: boolean
  onClose: () => void
}

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled])'

/** Fixed sidebar on large screens. On small screens it slides in as a drawer. */
export function Sidebar({ role, open, onClose }: SidebarProps) {
  const items = visibleNavItems(role)
  const asideRef = useRef<HTMLElement>(null)
  // Read the latest close handler without re-running the focus effect when the parent re-renders.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    if (!open) return
    // The element that opened the drawer (the Menu button) gets focus back when it closes.
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => Array.from(asideRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? [])
    focusable()[0]?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return

      // Keep Tab and Shift+Tab inside the open drawer.
      const controls = focusable()
      const first = controls[0]
      const last = controls[controls.length - 1]
      const index = controls.indexOf(document.activeElement as HTMLElement)
      if (!first || !last) {
        event.preventDefault()
      } else if (event.shiftKey && index <= 0) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (index === -1 || index === controls.length - 1)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener?.isConnected) opener.focus()
    }
  }, [open])

  return (
    <>
      {open && <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-40 bg-gray-900/50 lg:hidden" />}
      <aside
        ref={asideRef}
        aria-label="Sidebar"
        data-open={open ? 'true' : 'false'}
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col gap-6 border-r border-gray-200 bg-white p-4 transition-transform dark:border-gray-800 dark:bg-gray-900 lg:static lg:z-auto lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <p className="px-2 text-lg font-semibold text-gray-900 dark:text-gray-100">Admin Dashboard</p>
        <nav aria-label="Main">
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.to === '/dashboard'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `block rounded-lg px-3 py-2 text-sm font-medium ${
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300'
                        : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>
    </>
  )
}
