import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'

function DrawerHarness({ onClose = () => {} }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <MemoryRouter>
      <button type="button" onClick={() => setOpen(true)}>
        Open menu
      </button>
      <Sidebar
        role="super_admin"
        open={open}
        onClose={() => {
          onClose()
          setOpen(false)
        }}
      />
    </MemoryRouter>
  )
}

describe('Sidebar drawer keyboard behaviour', () => {
  it('closes when Escape is pressed', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<DrawerHarness onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('complementary', { name: 'Sidebar' })).toHaveAttribute('data-open', 'false')
  })

  it('returns focus to the Menu button after closing', async () => {
    const user = userEvent.setup()
    render(<DrawerHarness />)
    const opener = screen.getByRole('button', { name: 'Open menu' })

    await user.click(opener)
    await user.keyboard('{Escape}')

    expect(opener).toHaveFocus()
  })

  it('keeps Tab inside the open drawer', async () => {
    const user = userEvent.setup()
    render(<DrawerHarness />)
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' })

    for (let press = 0; press < 12; press += 1) {
      await user.tab()
      expect(sidebar.contains(document.activeElement)).toBe(true)
    }
  })

  it('wraps Shift+Tab from the first link to the last link', async () => {
    const user = userEvent.setup()
    render(<DrawerHarness />)
    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    const sidebar = screen.getByRole('complementary', { name: 'Sidebar' })
    const links = Array.from(sidebar.querySelectorAll('a'))

    await user.keyboard('{Shift>}{Tab}{/Shift}')

    expect(document.activeElement).toBe(links[links.length - 1])
  })
})
