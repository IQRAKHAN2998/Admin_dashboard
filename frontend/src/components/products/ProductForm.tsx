import { useState, type FormEvent } from 'react'
import { Button } from '../ui/Button'
import { Input } from '../ui/Input'
import { ApiError } from '../../lib/api'
import { GENERIC_ERROR_MESSAGE } from '../../lib/errors'
import { MAX_STOCK, type ProductFormValues, type ProductWritePayload, changedProductFields, toProductPayload } from '../../features/products/types'

export type ProductFormErrors = Partial<Record<keyof ProductFormValues, string>>

// Backend: NUMERIC(10, 2) allows up to 8 digits before the decimal point.
const PRICE_PATTERN = /^\d{1,8}(\.\d{1,2})?$/
const STOCK_PATTERN = /^\d+$/

/** Client-side checks that mirror the backend rules. The server stays the final authority. */
export function validateProductForm(values: ProductFormValues): ProductFormErrors {
  const errors: ProductFormErrors = {}

  const name = values.name.trim()
  if (!name) errors.name = 'Enter the product name.'
  else if (name.length > 200) errors.name = 'Name must be 200 characters or fewer.'

  const category = values.category.trim()
  if (!category) errors.category = 'Enter a category.'
  else if (category.length > 100) errors.category = 'Category must be 100 characters or fewer.'

  const price = values.price.trim()
  if (!price) errors.price = 'Enter a price in PKR.'
  else if (!PRICE_PATTERN.test(price)) errors.price = 'Enter a price with up to two decimals, such as 1250.50.'
  else if (Number(price) <= 0) errors.price = 'Price must be greater than zero.'

  const stock = values.stock.trim()
  if (!stock) errors.stock = 'Enter the stock quantity.'
  else if (!STOCK_PATTERN.test(stock)) errors.stock = 'Stock must be a whole number.'
  else if (Number(stock) > MAX_STOCK) errors.stock = `Stock must be ${MAX_STOCK.toLocaleString('en-US')} or fewer.`

  if (values.description.trim().length > 5000) errors.description = 'Description must be 5,000 characters or fewer.'

  return errors
}

type ProductFormProps = {
  initialValues: ProductFormValues
  submitLabel: string
  onCancel: () => void
} & (
  | {
      mode: 'create'
      /** Receives the validated payload. Rejects with an ApiError when the server refuses it. */
      onSubmit: (payload: ProductWritePayload) => Promise<void>
    }
  | {
      mode: 'edit'
      /** Receives only the changed fields, which may be none. Rejects with an ApiError when the server refuses them. */
      onSubmit: (changes: Partial<ProductWritePayload>) => Promise<void>
    }
)

export function ProductForm(props: ProductFormProps) {
  const { mode, initialValues, submitLabel, onCancel } = props
  // The values as they were when the form opened. A later refetch must not move this baseline,
  // or an untouched field would look edited and overwrite the newer server value.
  const [openedWith] = useState<ProductFormValues>(initialValues)
  const [values, setValues] = useState<ProductFormValues>(initialValues)
  const [errors, setErrors] = useState<ProductFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  function update(field: keyof ProductFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const clientErrors = validateProductForm(values)
    setErrors(clientErrors)
    setFormError(null)
    if (Object.keys(clientErrors).length > 0) return

    setSubmitting(true)
    try {
      if (props.mode === 'edit') await props.onSubmit(changedProductFields(openedWith, values))
      else await props.onSubmit(toProductPayload(values))
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors as ProductFormErrors)
        setFormError(error.message)
      } else {
        setFormError(GENERIC_ERROR_MESSAGE)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4" aria-label={mode === 'create' ? 'New product' : 'Edit product'}>
      {formError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
          {formError}
        </p>
      )}

      <Input label="Name" value={values.name} error={errors.name} maxLength={200} onChange={(e) => update('name', e.target.value)} />
      <Input label="Category" value={values.category} error={errors.category} maxLength={100} onChange={(e) => update('category', e.target.value)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Price (PKR)"
          inputMode="decimal"
          value={values.price}
          error={errors.price}
          hint="Up to two decimals, such as 1250.50"
          onChange={(e) => update('price', e.target.value)}
        />
        <Input
          label="Stock"
          inputMode="numeric"
          value={values.stock}
          error={errors.stock}
          hint="Whole units on hand"
          onChange={(e) => update('stock', e.target.value)}
        />
      </div>

      <div className="space-y-1">
        <label htmlFor="product-description" className="block text-sm font-medium text-gray-700 dark:text-gray-200">
          Description <span className="font-normal text-gray-500 dark:text-gray-400">(optional)</span>
        </label>
        <textarea
          id="product-description"
          rows={4}
          value={values.description}
          onChange={(e) => update('description', e.target.value)}
          aria-invalid={errors.description ? true : undefined}
          className="block w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        />
        {errors.description && <p className="text-sm text-red-600 dark:text-red-400">{errors.description}</p>}
      </div>

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button variant="secondary" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
