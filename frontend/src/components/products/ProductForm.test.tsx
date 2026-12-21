import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EMPTY_PRODUCT_FORM, type ProductFormValues } from '../../features/products/types'
import { ApiError } from '../../lib/api'
import { ProductForm, validateProductForm } from './ProductForm'

const VALID: ProductFormValues = {
  name: 'Ceramic mug',
  category: 'Mugs',
  price: '850.00',
  stock: '12',
  description: 'Glazed stoneware',
}

describe('validateProductForm', () => {
  it('accepts a complete, valid product', () => {
    expect(validateProductForm(VALID)).toEqual({})
  })

  it('requires a name, category, price, and stock', () => {
    const errors = validateProductForm({ ...VALID, name: '', category: '', price: '', stock: '' })
    expect(errors.name).toBe('Enter the product name.')
    expect(errors.category).toBe('Enter a category.')
    expect(errors.price).toBe('Enter a price in PKR.')
    expect(errors.stock).toBe('Enter the stock quantity.')
  })

  it('accepts at most two decimal places and at most eight whole digits', () => {
    const message = 'Enter a price with up to two decimals, such as 1250.50.'
    expect(validateProductForm({ ...VALID, price: '1250.555' }).price).toBe(message)
    expect(validateProductForm({ ...VALID, price: '123456789' }).price).toBe(message)
    expect(validateProductForm({ ...VALID, price: '99999999.99' }).price).toBeUndefined()
  })

  it('rejects a price of zero', () => {
    expect(validateProductForm({ ...VALID, price: '0.00' }).price).toBe('Price must be greater than zero.')
  })

  it('requires stock to be a whole number within the limit', () => {
    expect(validateProductForm({ ...VALID, stock: '1.5' }).stock).toBe('Stock must be a whole number.')
    expect(validateProductForm({ ...VALID, stock: '-1' }).stock).toBe('Stock must be a whole number.')
    expect(validateProductForm({ ...VALID, stock: '1000001' }).stock).toBe('Stock must be 1,000,000 or fewer.')
  })

  it('limits the description to 5,000 characters', () => {
    expect(validateProductForm({ ...VALID, description: 'a'.repeat(5001) }).description).toBe(
      'Description must be 5,000 characters or fewer.',
    )
  })
})

describe('ProductForm', () => {
  it('submits the trimmed payload when the form is valid', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <ProductForm mode="create" initialValues={EMPTY_PRODUCT_FORM} submitLabel="Create product" onSubmit={onSubmit} onCancel={() => undefined} />,
    )

    await user.type(screen.getByLabelText('Name'), '  Ceramic mug  ')
    await user.type(screen.getByLabelText('Category'), 'Mugs')
    await user.type(screen.getByLabelText('Price (PKR)'), '850')
    await user.clear(screen.getByLabelText('Stock'))
    await user.type(screen.getByLabelText('Stock'), '3')
    await user.click(screen.getByRole('button', { name: 'Create product' }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Ceramic mug',
      category: 'Mugs',
      price: '850',
      stock: 3,
      description: null,
    })
  })

  it('shows field errors and does not submit an incomplete form', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <ProductForm mode="create" initialValues={EMPTY_PRODUCT_FORM} submitLabel="Create product" onSubmit={onSubmit} onCancel={() => undefined} />,
    )

    await user.click(screen.getByRole('button', { name: 'Create product' }))

    expect(await screen.findByText('Enter the product name.')).toBeInTheDocument()
    expect(screen.getByText('Enter a price in PKR.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('does not send stock that changed on the server while the edit form was open', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    const form = (initialValues: ProductFormValues) => (
      <ProductForm mode="edit" initialValues={initialValues} submitLabel="Save changes" onSubmit={onSubmit} onCancel={() => undefined} />
    )
    const { rerender } = render(form(VALID))

    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Travel mug')
    // A refetch delivers lower stock, as after a new order.
    rerender(form({ ...VALID, stock: '9' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Travel mug' })
  })

  it('sends stock and a cleared description when those are edited', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <ProductForm mode="edit" initialValues={VALID} submitLabel="Save changes" onSubmit={onSubmit} onCancel={() => undefined} />,
    )

    await user.clear(screen.getByLabelText('Stock'))
    await user.type(screen.getByLabelText('Stock'), '20')
    await user.clear(screen.getByLabelText(/Description/))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(onSubmit).toHaveBeenCalledWith({ stock: 20, description: null })
  })

  it('treats the same price written differently as unchanged', async () => {
    const onSubmit = vi.fn(async () => undefined)
    const user = userEvent.setup()
    render(
      <ProductForm mode="edit" initialValues={VALID} submitLabel="Save changes" onSubmit={onSubmit} onCancel={() => undefined} />,
    )

    await user.clear(screen.getByLabelText('Price (PKR)'))
    await user.type(screen.getByLabelText('Price (PKR)'), '850')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(onSubmit).toHaveBeenCalledWith({})
  })

  it('shows server field errors next to the matching inputs', async () => {
    const onSubmit = vi.fn(async () => {
      throw new ApiError(422, 'Please check the highlighted fields.', { price: 'Price is too precise.' })
    })
    const user = userEvent.setup()
    render(
      <ProductForm mode="edit" initialValues={VALID} submitLabel="Save changes" onSubmit={onSubmit} onCancel={() => undefined} />,
    )

    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Price is too precise.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Please check the highlighted fields.')
    expect(screen.getByLabelText('Price (PKR)')).toHaveAttribute('aria-invalid', 'true')
  })
})
