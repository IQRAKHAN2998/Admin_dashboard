import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EMPTY_USER_FORM, type UserFormValues } from '../../features/users/types'
import { ApiError } from '../../lib/api'
import { UserForm, validateUserForm } from './UserForm'

const VALID: UserFormValues = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  phone: '+92 300 1234567',
  status: 'active',
}

describe('validateUserForm', () => {
  it('accepts a complete, valid customer', () => {
    expect(validateUserForm(VALID)).toEqual({})
  })

  it('requires a name and an email', () => {
    const errors = validateUserForm(EMPTY_USER_FORM)
    expect(errors.name).toBe("Enter the customer's name.")
    expect(errors.email).toBe('Enter an email address.')
  })

  it('rejects a malformed email address', () => {
    expect(validateUserForm({ ...VALID, email: 'ada@example' }).email).toBe(
      'Enter a valid email address, such as name@example.com.',
    )
  })

  it('rejects phone numbers that contain letters', () => {
    expect(validateUserForm({ ...VALID, phone: 'call-me' }).phone).toMatch(/only digits/)
  })

  it('rejects a name longer than 100 characters', () => {
    expect(validateUserForm({ ...VALID, name: 'a'.repeat(101) }).name).toBe('Name must be 100 characters or fewer.')
  })

  it('allows an empty phone, which is stored as no phone', () => {
    expect(validateUserForm({ ...VALID, phone: '' })).toEqual({})
  })
})

describe('UserForm', () => {
  it('shows field errors and does not submit an incomplete form', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <UserForm mode="create" initialValues={EMPTY_USER_FORM} submitLabel="Create customer" onSubmit={onSubmit} />,
    )

    await user.click(screen.getByRole('button', { name: 'Create customer' }))

    expect(await screen.findByText("Enter the customer's name.")).toBeInTheDocument()
    expect(screen.getByText('Enter an email address.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits the typed values when they are valid', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <UserForm mode="create" initialValues={EMPTY_USER_FORM} submitLabel="Create customer" onSubmit={onSubmit} />,
    )

    await user.type(screen.getByLabelText('Name'), 'Ada Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Create customer' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ada Lovelace', email: 'ada@example.com', status: 'active' }),
    )
  })

  it('shows server field errors next to the matching inputs', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(422, 'Please check the highlighted fields.', { email: 'This email is already in use.' })
    })
    const user = userEvent.setup()
    render(
      <UserForm mode="create" initialValues={EMPTY_USER_FORM} submitLabel="Create customer" onSubmit={onSubmit} />,
    )

    await user.type(screen.getByLabelText('Name'), 'Ada Lovelace')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Create customer' }))

    expect(await screen.findByText('This email is already in use.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.')
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  })
})
