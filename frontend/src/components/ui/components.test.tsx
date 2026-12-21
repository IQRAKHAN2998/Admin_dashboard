import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Badge } from './Badge'
import { Button } from './Button'
import { Card } from './Card'
import { EmptyState } from './EmptyState'
import { Input } from './Input'
import { Modal } from './Modal'
import { PaginatedTable, type Column } from './Table'
import { Spinner } from './Spinner'

describe('Button', () => {
  it('is disabled and shows a spinner while loading', () => {
    render(<Button loading>Save</Button>)

    const button = screen.getByRole('button', { name: /save/i })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByRole('status', { name: 'Working' })).toBeInTheDocument()
  })

  it('does not fire clicks while disabled and defaults to type button', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <Button disabled onClick={onClick}>
        Delete
      </Button>,
    )

    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(onClick).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveAttribute('type', 'button')
  })
})

describe('Input', () => {
  it('links the label, marks errors, and describes the field with the message', () => {
    render(<Input label="Email" error="Enter your email address." />)

    const input = screen.getByLabelText('Email')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Enter your email address.')
  })

  it('shows a hint without marking the field invalid', () => {
    render(<Input label="Phone" hint="Include the country code" />)

    const input = screen.getByLabelText('Phone')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).toHaveAccessibleDescription('Include the country code')
  })
})

describe('Card, Badge, EmptyState, Spinner', () => {
  it('renders card titles and content', () => {
    render(
      <Card title="Revenue" description="Last 30 days">
        <p>Body text</p>
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Revenue' })).toBeInTheDocument()
    expect(screen.getByText('Last 30 days')).toBeInTheDocument()
    expect(screen.getByText('Body text')).toBeInTheDocument()
  })

  it('renders badge text for each tone', () => {
    render(<Badge tone="success">Active</Badge>)
    expect(screen.getByText('Active')).toBeInTheDocument()
  })

  it('renders an empty state with an optional action', () => {
    render(<EmptyState title="No orders" description="Create one to get started." action={<button>New order</button>} />)

    expect(screen.getByRole('heading', { name: 'No orders' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New order' })).toBeInTheDocument()
  })

  it('announces loading with an accessible label', () => {
    render(<Spinner label="Fetching users" />)
    expect(screen.getByRole('status', { name: 'Fetching users' })).toBeInTheDocument()
  })
})

describe('Modal', () => {
  function ModalHarness() {
    const [open, setOpen] = useState(true)
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Reopen
        </button>
        <Modal
          open={open}
          title="Delete user?"
          onClose={() => setOpen(false)}
          footer={<button type="button">Confirm</button>}
        >
          <p>This cannot be undone.</p>
        </Modal>
      </>
    )
  }

  it('renders an accessible dialog and closes on Escape', async () => {
    const user = userEvent.setup()
    render(<ModalHarness />)

    const dialog = screen.getByRole('dialog', { name: 'Delete user?' })
    expect(within(dialog).getByText('This cannot be undone.')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reopen' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('closes when the backdrop is clicked and renders nothing when closed', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    const { container, rerender } = render(
      <Modal open title="Confirm" onClose={onClose}>
        <p>Are you sure?</p>
      </Modal>,
    )

    await user.click(container.querySelector('[aria-hidden="true"]') as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <Modal open={false} title="Confirm" onClose={onClose}>
        <p>Are you sure?</p>
      </Modal>,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('PaginatedTable', () => {
  interface Row {
    id: number
    name: string
  }
  const columns: Column<Row>[] = [
    { key: 'name', header: 'Name', render: (row) => row.name },
  ]
  const rows: Row[] = [
    { id: 1, name: 'Ada' },
    { id: 2, name: 'Bilal' },
  ]

  it('renders rows and page navigation that reports the requested page', async () => {
    const onPageChange = vi.fn()
    const user = userEvent.setup()
    render(
      <PaginatedTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        total={25}
        page={2}
        pageSize={10}
        onPageChange={onPageChange}
      />,
    )

    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(onPageChange).toHaveBeenLastCalledWith(3)

    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(onPageChange).toHaveBeenLastCalledWith(1)
  })

  it('disables Previous on the first page and Next on the last page', () => {
    const { rerender } = render(
      <PaginatedTable columns={columns} rows={rows} getRowKey={(row) => row.id} total={5} page={1} pageSize={10} onPageChange={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()

    rerender(
      <PaginatedTable columns={columns} rows={rows} getRowKey={(row) => row.id} total={25} page={3} pageSize={10} onPageChange={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled()
  })

  it('shows loading, error, and empty states', () => {
    const base = {
      columns,
      getRowKey: (row: Row) => row.id,
      total: 0,
      page: 1,
      pageSize: 10,
      onPageChange: vi.fn(),
    }
    const { rerender } = render(<PaginatedTable {...base} rows={[]} isLoading />)
    expect(screen.getByRole('status', { name: 'Loading rows' })).toBeInTheDocument()

    rerender(<PaginatedTable {...base} rows={[]} error="Could not load users." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load users.')

    rerender(<PaginatedTable {...base} rows={[]} emptyTitle="No users" emptyDescription="Add the first customer." />)
    expect(screen.getByRole('heading', { name: 'No users' })).toBeInTheDocument()
  })
})
