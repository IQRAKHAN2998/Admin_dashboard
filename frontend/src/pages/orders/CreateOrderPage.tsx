import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { CustomerPicker, type CustomerChoice } from '../../components/orders/CustomerPicker'
import type { OrderItemWritePayload, OrderPreview } from '../../features/orders/types'
import { requestOrderPreview, useCreateOrder } from '../../features/orders/useOrders'
import type { Product } from '../../features/products/types'
import { useProductList } from '../../features/products/useProducts'
import { messageFor } from '../../lib/errors'
import { useDocumentTitle } from '../../lib/documentTitle'
import { formatMoney } from '../../lib/money'

/** Wait this long after the last change before asking the server for a new total. */
const PREVIEW_DELAY_MS = 300
const MAX_LINES = 50
const MAX_QUANTITY = 1000
const QUANTITY_PATTERN = /^\d+$/

interface DraftLine {
  productId: number
  productName: string
  quantity: string
}

/** A whole-number quantity from 1 to MAX_QUANTITY, or null when the text is not valid. */
function parseQuantity(value: string): number | null {
  const trimmed = value.trim()
  if (!QUANTITY_PATTERN.test(trimmed)) return null
  const quantity = Number(trimmed)
  return quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : null
}

/** Create an order for an active customer. The total and stock check come from the preview endpoint; nothing is reserved until submit. */
export function CreateOrderPage() {
  useDocumentTitle('New order')
  const navigate = useNavigate()
  const createOrder = useCreateOrder()
  const [customer, setCustomer] = useState<CustomerChoice | null>(null)
  const [lines, setLines] = useState<DraftLine[]>([])
  const [productSearch, setProductSearch] = useState('')
  const productsQuery = useProductList({ search: productSearch, category: '', stock: 'all', page: 1 })
  // Each preview is stored with the item list it was made for, so an old total is never shown against new lines.
  const [preview, setPreview] = useState<{ key: string; data: OrderPreview } | null>(null)
  const [previewError, setPreviewError] = useState<{ key: string; message: string } | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const latestRequest = useRef(0)

  const quantities = lines.map((line) => parseQuantity(line.quantity))
  const itemsReady = lines.length > 0 && quantities.every((quantity) => quantity !== null)
  const items: OrderItemWritePayload[] = itemsReady
    ? lines.map((line, index) => ({ product_id: line.productId, quantity: quantities[index] ?? 0 }))
    : []
  const previewKey = itemsReady ? JSON.stringify(items) : ''

  useEffect(() => {
    if (!previewKey) return
    const requestId = latestRequest.current + 1
    latestRequest.current = requestId
    const requestedItems = JSON.parse(previewKey) as OrderItemWritePayload[]

    const timer = window.setTimeout(() => {
      requestOrderPreview(requestedItems)
        .then((data) => {
          if (requestId === latestRequest.current) setPreview({ key: previewKey, data })
        })
        .catch((error: unknown) => {
          if (requestId === latestRequest.current) setPreviewError({ key: previewKey, message: messageFor(error) })
        })
    }, PREVIEW_DELAY_MS)

    return () => window.clearTimeout(timer)
  }, [previewKey])

  const currentPreview = preview && preview.key === previewKey ? preview.data : null
  const currentPreviewError = previewError && previewError.key === previewKey ? previewError.message : null
  const previewLoading = itemsReady && currentPreview === null && currentPreviewError === null
  const canSubmit =
    customer !== null && itemsReady && currentPreview !== null && currentPreview.can_place && !createOrder.isPending

  function addProduct(product: Product) {
    setSubmitError(null)
    setLines((current) => {
      if (current.some((line) => line.productId === product.id) || current.length >= MAX_LINES) return current
      return [...current, { productId: product.id, productName: product.name, quantity: '1' }]
    })
  }

  function setQuantity(productId: number, value: string) {
    setSubmitError(null)
    setLines((current) => current.map((line) => (line.productId === productId ? { ...line, quantity: value } : line)))
  }

  function removeLine(productId: number) {
    setSubmitError(null)
    setLines((current) => current.filter((line) => line.productId !== productId))
  }

  async function placeOrder() {
    if (!customer || !itemsReady) return
    setSubmitError(null)
    try {
      const order = await createOrder.mutateAsync({ user_id: customer.id, items })
      navigate(`/dashboard/orders/${order.id}`)
    } catch (error) {
      setSubmitError(messageFor(error))
    }
  }

  const productResults = productsQuery.data?.items ?? []
  const addedIds = new Set(lines.map((line) => line.productId))

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">New order</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Choose an active customer and the products to order. The total and stock check update as you change the order.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card title="Customer">
            <CustomerPicker
              label="Customer"
              activeOnly
              selected={customer}
              onSelect={(choice) => {
                setSubmitError(null)
                setCustomer(choice)
              }}
              onClear={() => {
                setSubmitError(null)
                setCustomer(null)
              }}
            />
          </Card>

          <Card title="Products">
            <div className="space-y-4">
              <Input
                label="Search products"
                type="search"
                autoComplete="off"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
              />

              {productsQuery.isError && (
                <ErrorState
                  message="Products could not be loaded."
                  onRetry={() => void productsQuery.refetch()}
                  retrying={productsQuery.isRefetching}
                />
              )}

              {productResults.length > 0 && (
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                  {productResults.map((product) => {
                    const added = addedIds.has(product.id)
                    return (
                      <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
                        <span>
                          <span className="font-medium text-gray-900 dark:text-gray-100">{product.name}</span>{' '}
                          <span className="text-gray-500 dark:text-gray-400">
                            {formatMoney(product.price)} · {product.stock} in stock
                          </span>
                        </span>
                        <Button
                          variant="secondary"
                          disabled={added || lines.length >= MAX_LINES}
                          onClick={() => addProduct(product)}
                          aria-label={`Add ${product.name}`}
                        >
                          {added ? 'Added' : 'Add'}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}

              {lines.length >= MAX_LINES && (
                <p className="text-sm text-gray-500 dark:text-gray-400">An order can hold at most {MAX_LINES} products.</p>
              )}
            </div>
          </Card>

          <Card title="Order lines">
            {lines.length === 0 ? (
              <EmptyState title="No products yet" description="Search for products above and add them to this order." />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-800">
                  <thead>
                    <tr className="text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                      <th scope="col" className="py-2 pr-4">Product</th>
                      <th scope="col" className="py-2 pr-4">Quantity</th>
                      <th scope="col" className="py-2 pr-4">Line total</th>
                      <th scope="col" className="py-2"><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {lines.map((line, index) => {
                      const previewLine = currentPreview?.lines.find((entry) => entry.product_id === line.productId)
                      const quantityInvalid = quantities[index] === null
                      return (
                        <tr key={line.productId}>
                          <td className="py-3 pr-4 align-top">
                            <span className="font-medium text-gray-900 dark:text-gray-100">{line.productName}</span>
                            {previewLine && !previewLine.sufficient_stock && (
                              <p className="text-xs text-red-600 dark:text-red-400">Only {previewLine.stock_available} in stock</p>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-top">
                            <input
                              type="text"
                              inputMode="numeric"
                              aria-label={`Quantity for ${line.productName}`}
                              aria-invalid={quantityInvalid || undefined}
                              value={line.quantity}
                              onChange={(event) => setQuantity(line.productId, event.target.value)}
                              className={`w-24 rounded-lg border bg-white px-3 py-1.5 text-sm text-gray-900 dark:bg-gray-900 dark:text-gray-100 ${
                                quantityInvalid ? 'border-red-500' : 'border-gray-300 dark:border-gray-700'
                              }`}
                            />
                            {quantityInvalid && (
                              <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                                Enter a whole number from 1 to {MAX_QUANTITY.toLocaleString('en-US')}.
                              </p>
                            )}
                          </td>
                          <td className="py-3 pr-4 align-top text-gray-900 dark:text-gray-100">
                            {previewLine ? formatMoney(previewLine.subtotal) : '—'}
                          </td>
                          <td className="py-3 align-top text-right">
                            <Button variant="ghost" aria-label={`Remove ${line.productName}`} onClick={() => removeLine(line.productId)}>
                              Remove
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-1">
          <Card title="Order total">
            {!itemsReady ? (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {lines.length === 0 ? 'Add products to see the total.' : 'Fix the quantities to see the total.'}
              </p>
            ) : previewLoading ? (
              <div className="flex justify-center py-6">
                <Spinner label="Checking total" />
              </div>
            ) : currentPreview ? (
              <div className="space-y-4">
                <p className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{formatMoney(currentPreview.total_amount)}</p>
                {currentPreview.stock_warnings.length > 0 && (
                  <ul role="alert" className="space-y-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
                    {currentPreview.stock_warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {currentPreviewError}
              </p>
            )}

            {submitError && (
              <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
                {submitError}
              </p>
            )}

            <div className="mt-6 space-y-3">
              {!customer && <p className="text-sm text-gray-500 dark:text-gray-400">Choose a customer to place the order.</p>}
              <Button className="w-full" loading={createOrder.isPending} disabled={!canSubmit} onClick={() => void placeOrder()}>
                Place order
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
