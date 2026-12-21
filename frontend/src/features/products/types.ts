/** Product shapes. Mirrors backend/app/schemas/product.py. Decimal values arrive as strings so no precision is lost. */

export interface Product {
  id: number
  name: string
  description: string | null
  price: string
  stock: number
  category: string
  created_at: string
}

/** One order line for a product: the approved sales-history fields. */
export interface ProductSale {
  order_id: number
  order_date: string
  order_status: string
  customer_name: string
  quantity: number
  unit_price: string
  subtotal: string
}

/** Products at or below this many units show as low stock. Mirrors LOW_STOCK_THRESHOLD in backend/app/services/product_service.py. */
export const LOW_STOCK_THRESHOLD = 5

/** Largest stock quantity the API accepts. Mirrors MAX_STOCK in backend/app/schemas/product.py. */
export const MAX_STOCK = 1_000_000

export function isLowStock(stock: number): boolean {
  return stock <= LOW_STOCK_THRESHOLD
}

/** Values typed into the create and edit form. Everything is text until it is validated. */
export interface ProductFormValues {
  name: string
  category: string
  price: string
  stock: string
  description: string
}

/** Body sent to POST /products and PATCH /products/{id}. A blank description is sent as null. */
export interface ProductWritePayload {
  name: string
  category: string
  price: string
  stock: number
  description: string | null
}

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  name: '',
  category: '',
  price: '',
  stock: '0',
  description: '',
}

export function toProductPayload(values: ProductFormValues): ProductWritePayload {
  return {
    name: values.name.trim(),
    category: values.category.trim(),
    price: values.price.trim(),
    stock: Number(values.stock.trim()),
    description: values.description.trim() || null,
  }
}

/**
 * The fields an edit actually changed, for PATCH /products/{id}. Unchanged fields are left out so that saving
 * cannot overwrite a newer server value, such as stock reduced by an order while the form was open.
 */
export function changedProductFields(before: ProductFormValues, after: ProductFormValues): Partial<ProductWritePayload> {
  const original = toProductPayload(before)
  const edited = toProductPayload(after)
  const changes: Partial<ProductWritePayload> = {}

  if (edited.name !== original.name) changes.name = edited.name
  if (edited.category !== original.category) changes.category = edited.category
  // Compared as numbers so that "850" and "850.00" count as the same price. The string is what gets sent.
  if (Number(edited.price) !== Number(original.price)) changes.price = edited.price
  if (edited.stock !== original.stock) changes.stock = edited.stock
  if (edited.description !== original.description) changes.description = edited.description

  return changes
}

export function formValuesFromProduct(product: Product): ProductFormValues {
  return {
    name: product.name,
    category: product.category,
    price: product.price,
    stock: String(product.stock),
    description: product.description ?? '',
  }
}
