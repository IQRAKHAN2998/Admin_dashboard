import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { accessibilityProblems } from '../../test/axe'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { Input } from './Input'
import { Modal } from './Modal'
import { PaginatedTable, type Column } from './Table'
import { Select } from './Select'
import { Spinner } from './Spinner'

describe('Spinner labels', () => {
  it('shows the loading label on screen and announces the same label', () => {
    render(<Spinner label="Loading orders" />)

    expect(screen.getByRole('status', { name: 'Loading orders' })).toHaveTextContent('Loading orders')
  })

  it('keeps a compact spinner announced but without visible text', () => {
    render(<Spinner label="Working" showLabel={false} />)

    expect(screen.getByRole('status', { name: 'Working' }).textContent).toBe('')
  })
})

describe('Modal focus', () => {
  function Dialogs() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open dialog
        </button>
        <Modal
          open={open}
          title="Delete customer?"
          onClose={() => setOpen(false)}
          footer={
            <>
              <button type="button">Cancel</button>
              <button type="button">Delete</button>
            </>
          }
        >
          <p>This cannot be undone.</p>
        </Modal>
      </>
    )
  }

  it('moves focus into the dialog, keeps Tab inside it, and returns focus to the opener on close', async () => {
    const user = userEvent.setup()
    render(<Dialogs />)
    const opener = screen.getByRole('button', { name: 'Open dialog' })

    await user.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Delete customer?' })
    expect(dialog.contains(document.activeElement)).toBe(true)

    for (let press = 0; press < 6; press += 1) {
      await user.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('wraps Shift+Tab from the start of the dialog to its last control', async () => {
    const user = userEvent.setup()
    render(<Dialogs />)
    await user.click(screen.getByRole('button', { name: 'Open dialog' }))

    await user.keyboard('{Shift>}{Tab}{/Shift}')

    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
  })
})

describe('ErrorState', () => {
  it('announces the message and shows no retry when none is given', () => {
    render(<ErrorState message="The customers could not be loaded." />)

    expect(screen.getByRole('alert')).toHaveTextContent('The customers could not be loaded.')
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument()
  })

  it('calls the retry when Try again is pressed', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<ErrorState message="Could not load." onRetry={onRetry} />)

    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('disables the retry button while a retry is running', () => {
    render(<ErrorState message="Could not load." onRetry={() => {}} retrying />)

    expect(screen.getByRole('button', { name: /try again/i })).toBeDisabled()
  })
})

describe('PaginatedTable retry and loading label', () => {
  interface Row {
    id: number
    name: string
  }
  const columns: Column<Row>[] = [{ key: 'name', header: 'Name', render: (row) => row.name }]
  const base = {
    columns,
    rows: [] as Row[],
    getRowKey: (row: Row) => row.id,
    total: 0,
    page: 1,
    pageSize: 10,
    onPageChange: vi.fn(),
  }

  it('offers a retry from its error state', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    render(<PaginatedTable {...base} error="The customers could not be loaded." onRetry={onRetry} />)

    await user.click(screen.getByRole('button', { name: /try again/i }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('uses the page-specific loading label', () => {
    render(<PaginatedTable {...base} isLoading loadingLabel="Loading customers" />)

    expect(screen.getByRole('status', { name: 'Loading customers' })).toHaveTextContent('Loading customers')
  })
})

describe('shared components pass automated accessibility checks', () => {
  it('buttons, form fields, and selects', async () => {
    const { container } = render(
      <div>
        <Button>Save</Button>
        <Button variant="danger" loading>
          Delete
        </Button>
        <Input label="Email" error="Enter your email address." />
        <Select label="Status" options={[{ value: 'all', label: 'All statuses' }]} hint="Filter the list" />
      </div>,
    )

    expect(await accessibilityProblems(container)).toEqual([])
  })

  it('loading, empty, and error states', async () => {
    const { container } = render(
      <div>
        <Spinner label="Loading customers" />
        <EmptyState title="No customers" description="Add the first customer to get started." />
        <ErrorState message="The customers could not be loaded." onRetry={() => {}} />
      </div>,
    )

    expect(await accessibilityProblems(container)).toEqual([])
  })

  it('an open dialog', async () => {
    const { container } = render(
      <Modal open title="Delete customer?" onClose={() => {}} footer={<Button variant="secondary">Cancel</Button>}>
        <p>This cannot be undone.</p>
      </Modal>,
    )

    expect(await accessibilityProblems(container)).toEqual([])
  })
})
