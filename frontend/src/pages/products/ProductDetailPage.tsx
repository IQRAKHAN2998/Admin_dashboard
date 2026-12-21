import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import { Spinner } from '../../components/ui/Spinner'
import { ProductForm } from '../../components/products/ProductForm'
import { formatDateTime } from '../../features/overview/formatters'
import { MAX_STOCK, formValuesFromProduct, isLowStock, type ProductSale } from '../../features/products/types'
import { PAGE_SIZE, useDeleteProduct, useProduct, useProductSales, useUpdateProduct } from '../../features/products/useProducts'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { messageFor } from '../../lib/errors'
import { formatMoney } from '../../lib/money'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import { ErrorState } from '../../components/ui/ErrorState'

const NOT_FOUND_MESSAGE = 'This product could not be found.'
const LOAD_FAILED_MESSAGE = 'The product could not be loaded. Please try again.'
const STOCK_PATTERN = /^\d+$/

const buildSalesColumns = (timeZone: string): Column<ProductSale>[] => [
  { key: 'order', header: 'Order', render: (sale) => `#${sale.order_id}` },
  { key: 'date', header: 'Order date', render: (sale) => formatDateTime(sale.order_date, timeZone) },
  { key: 'customer', header: 'Customer', render: (sale) => sale.customer_name },
  { key: 'status', header: 'Status', render: (sale) => <span className="capitalize">{sale.order_status}</span> },
  { key: 'quantity', header: 'Quantity', render: (sale) => sale.quantity },
  { key: 'unit_price', header: 'Unit price', render: (sale) => formatMoney(sale.unit_price) },
  { key: 'subtotal', header: 'Line subtotal', render: (sale) => formatMoney(sale.subtotal) },
]

/** Checks the id from the URL before any data is requested. */
export function ProductDetailPage() {
  const { productId: productIdParam } = useParams()
  const id = Number(productIdParam)
  if (!Number.isInteger(id) || id <= 0) {
    return <EmptyState title="Product not found" description={NOT_FOUND_MESSAGE} />
  }
  return <ProductDetail productId={id} />
}

function ProductDetail({ productId }: { productId: number }) {
  const navigate = useNavigate()
  const { admin, displayTimezone } = useAuth()
  const productQuery = useProduct(productId)
  useDocumentTitle(productQuery.data?.name ?? 'Product')
  const [salesPage, setSalesPage] = useState(1)
  const salesQuery = useProductSales(productId, salesPage)
  const updateProduct = useUpdateProduct(productId)
  const deleteProduct = useDeleteProduct(productId)
  const [editing, setEditing] = useState(false)
  const [stockDraft, setStockDraft] = useState<string | null>(null)
  const [stockError, setStockError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const writable = canWrite(admin?.role)
  const canDelete = admin?.role === 'super_admin'

  if (productQuery.isError) {
    const notFound = productQuery.error instanceof ApiError && productQuery.error.status === 404
    return (
      <div className="space-y-4">
        <BackLink />
        <ErrorState
          message={notFound ? NOT_FOUND_MESSAGE : LOAD_FAILED_MESSAGE}
          onRetry={notFound ? undefined : () => void productQuery.refetch()}
          retrying={productQuery.isRefetching}
        />
      </div>
    )
  }

  const product = productQuery.data
  if (!product) {
    return (
      <div className="flex justify-center py-16">
        <Spinner label="Loading product" />
      </div>
    )
  }

  const stockValue = stockDraft ?? String(product.stock)

  async function saveStock() {
    setStockError(null)
    setActionError(null)
    const value = stockValue.trim()
    if (!STOCK_PATTERN.test(value)) {
      setStockError('Stock must be a whole number.')
      return
    }
    if (Number(value) > MAX_STOCK) {
      setStockError(`Stock must be ${MAX_STOCK.toLocaleString('en-US')} or fewer.`)
      return
    }
    try {
      await updateProduct.mutateAsync({ stock: Number(value) })
      setStockDraft(null)
    } catch (error) {
      setStockError(messageFor(error))
    }
  }

  function closeDeleteDialog() {
    setDeleteOpen(false)
    setDeleteError(null)
  }

  async function handleDelete() {
    setDeleteError(null)
    try {
      await deleteProduct.mutateAsync()
      navigate('/dashboard/products', { replace: true, state: { focusAfterDelete: true } })
    } catch (error) {
      // A 409 means the product appears in orders. The server message explains why.
      setDeleteError(messageFor(error))
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <BackLink />
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{product.name}</h1>
            {isLowStock(product.stock) && <Badge tone="warning">Low stock</Badge>}
          </div>

          {writable && !editing && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setEditing(true)}>
                Edit
              </Button>
              {canDelete && (
                <Button
                  variant="danger"
                  onClick={() => {
                    setDeleteError(null)
                    setDeleteOpen(true)
                  }}
                >
                  Delete product
                </Button>
              )}
            </div>
          )}
        </div>

        {actionError && (
          <p role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {actionError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-1">
          <Card title="Product details">
            {editing ? (
              <ProductForm
                mode="edit"
                initialValues={formValuesFromProduct(product)}
                submitLabel="Save changes"
                onSubmit={async (changes) => {
                  // Nothing changed means there is nothing to send.
                  if (Object.keys(changes).length > 0) await updateProduct.mutateAsync(changes)
                  setStockDraft(null)
                  setEditing(false)
                }}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <dl className="space-y-4 text-sm">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Category</dt>
                  <dd className="mt-1 text-gray-900 dark:text-gray-100">{product.category}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Price</dt>
                  <dd className="mt-1 text-gray-900 dark:text-gray-100">{formatMoney(product.price)}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Description</dt>
                  <dd className="mt-1 whitespace-pre-line text-gray-900 dark:text-gray-100">{product.description ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Created</dt>
                  <dd className="mt-1 text-gray-900 dark:text-gray-100">{formatDateTime(product.created_at, displayTimezone)}</dd>
                </div>
              </dl>
            )}
          </Card>

          {writable && !editing && (
            <Card title="Stock">
              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault()
                  void saveStock()
                }}
              >
                <Input
                  label="Units in stock"
                  inputMode="numeric"
                  value={stockValue}
                  error={stockError ?? undefined}
                  onChange={(event) => setStockDraft(event.target.value)}
                />
                <Button type="submit" variant="secondary" loading={updateProduct.isPending}>
                  Update stock
                </Button>
              </form>
            </Card>
          )}
        </div>

        <Card title="Sales history" className="min-w-0 lg:col-span-2">
          <PaginatedTable
            columns={buildSalesColumns(displayTimezone)}
            rows={salesQuery.data?.items ?? []}
            getRowKey={(sale) => sale.order_id}
            total={salesQuery.data?.total ?? 0}
            page={salesPage}
            pageSize={PAGE_SIZE}
            onPageChange={setSalesPage}
            isLoading={salesQuery.isPending}
            loadingLabel="Loading sales history"
            error={salesQuery.isError ? LOAD_FAILED_MESSAGE : undefined}
            onRetry={() => void salesQuery.refetch()}
            retrying={salesQuery.isRefetching}
            emptyTitle="No sales yet"
            emptyDescription="Orders that include this product will appear here."
          />
        </Card>
      </div>

      <Modal
        open={deleteOpen}
        title="Delete product?"
        onClose={closeDeleteDialog}
        footer={
          <>
            <Button variant="secondary" onClick={closeDeleteDialog} disabled={deleteProduct.isPending}>
              Cancel
            </Button>
            <Button variant="danger" loading={deleteProduct.isPending} onClick={handleDelete}>
              Delete
            </Button>
          </>
        }
      >
        <p>{`Delete ${product.name}? This cannot be undone.`}</p>
        <p className="mt-2">Products that appear in orders cannot be deleted.</p>
        {deleteError && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-500/20 dark:text-red-200">
            {deleteError}
          </p>
        )}
      </Modal>
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/dashboard/products" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
      ← Back to products
    </Link>
  )
}
