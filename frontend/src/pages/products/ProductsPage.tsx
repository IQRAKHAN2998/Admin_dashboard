import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { Select } from '../../components/ui/Select'
import { PaginatedTable, type Column } from '../../components/ui/Table'
import { ProductForm } from '../../components/products/ProductForm'
import { formatDateTime } from '../../features/overview/formatters'
import { EMPTY_PRODUCT_FORM, isLowStock, type Product } from '../../features/products/types'
import { PAGE_SIZE, useCreateProduct, useProductCategories, useProductList, type ProductListFilters } from '../../features/products/useProducts'
import { formatMoney } from '../../lib/money'
import { ApiError } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canWrite } from '../../lib/roles'
import { useDocumentTitle } from '../../lib/documentTitle'
import { pageParam, readChoice, readPage, useClampPage, useSyncedText, useUrlParams } from '../../lib/urlState'

const LOAD_FAILED_MESSAGE = 'The products could not be loaded. Please try again.'
const STOCK_VALUES = ['low'] as const

const STOCK_OPTIONS = [
  { value: 'all', label: 'All stock levels' },
  { value: 'low', label: 'Low stock only' },
]

const buildColumns = (timeZone: string): Column<Product>[] => [
  {
    key: 'name',
    header: 'Name',
    render: (product) => (
      <Link to={`/dashboard/products/${product.id}`} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
        {product.name}
      </Link>
    ),
  },
  { key: 'category', header: 'Category', render: (product) => product.category },
  { key: 'price', header: 'Price', render: (product) => formatMoney(product.price) },
  {
    key: 'stock',
    header: 'Stock',
    render: (product) => (
      <span className="flex items-center gap-2">
        {product.stock}
        {isLowStock(product.stock) && <Badge tone="warning">Low</Badge>}
      </span>
    ),
  },
  { key: 'created', header: 'Created', render: (product) => formatDateTime(product.created_at, timeZone) },
]

/** Product catalog. Search, category, stock filter, and page live in the URL (?q=&category=&stock=&page=). */
export function ProductsPage() {
  useDocumentTitle('Products')
  const { admin, displayTimezone } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const pageRef = useRef<HTMLDivElement>(null)
  const { searchParams, update } = useUrlParams()
  const filters: ProductListFilters = {
    search: searchParams.get('q') ?? '',
    category: searchParams.get('category') ?? '',
    stock: readChoice(searchParams, 'stock', STOCK_VALUES, 'all'),
    page: readPage(searchParams),
  }
  const [createOpen, setCreateOpen] = useState(false)
  const productsQuery = useProductList(filters)
  // Typing replaces the history entry and returns to page 1, so Back skips keystrokes.
  const [searchText, setSearchText] = useSyncedText(filters.search, (value) =>
    update({ q: value || null, page: null }, { replace: true }),
  )
  useClampPage({
    page: filters.page,
    total: productsQuery.data?.total,
    pageSize: PAGE_SIZE,
    ready: productsQuery.isSuccess && !productsQuery.isPlaceholderData,
    onClamp: (lastPage) => update({ page: pageParam(lastPage) }, { replace: true }),
  })
  const categoriesQuery = useProductCategories()
  const createProduct = useCreateProduct()

  // After a delete, the detail page sends focusAfterDelete. Put focus on the first row's name link,
  // or on New product when the list is empty, instead of losing it to the page body.
  useEffect(() => {
    const state = location.state as { focusAfterDelete?: boolean } | null
    if (!state?.focusAfterDelete || productsQuery.isPending) return
    const root = pageRef.current
    const target =
      root?.querySelector<HTMLElement>('tbody a') ??
      Array.from(root?.querySelectorAll<HTMLElement>('button') ?? []).find((button) => button.textContent?.trim() === 'New product')
    target?.focus()
    navigate(location.pathname + location.search, { replace: true, state: null })
  }, [location.state, location.pathname, location.search, productsQuery.isPending, navigate])

  const writable = canWrite(admin?.role)
  const hasFilters = filters.search.trim() !== '' || filters.category !== '' || filters.stock !== 'all'
  const categoryOptions = [
    { value: '', label: 'All categories' },
    ...(categoriesQuery.data ?? []).map((category) => ({ value: category, label: category })),
  ]

  let errorMessage: string | undefined
  if (productsQuery.isError) {
    errorMessage = productsQuery.error instanceof ApiError ? productsQuery.error.message : LOAD_FAILED_MESSAGE
  }

  return (
    <div ref={pageRef} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">Products</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Manage the catalog, stock levels, and sales history.</p>
        </div>
        {writable && <Button onClick={() => setCreateOpen(true)}>New product</Button>}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Search by name"
          type="search"
          autoComplete="off"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
        />
        <Select
          label="Category"
          options={categoryOptions}
          value={filters.category}
          onChange={(event) => update({ category: event.target.value || null, page: null })}
        />
        <Select
          label="Stock"
          options={STOCK_OPTIONS}
          value={filters.stock}
          onChange={(event) => update({ stock: event.target.value === 'low' ? 'low' : null, page: null })}
        />
      </div>

      <PaginatedTable
        columns={buildColumns(displayTimezone)}
        rows={productsQuery.data?.items ?? []}
        getRowKey={(product) => product.id}
        total={productsQuery.data?.total ?? 0}
        page={filters.page}
        pageSize={PAGE_SIZE}
        onPageChange={(page) => update({ page: pageParam(page) })}
        isLoading={productsQuery.isPending}
        loadingLabel="Loading products"
        onRetry={() => void productsQuery.refetch()}
        retrying={productsQuery.isRefetching}
        error={errorMessage}
        emptyTitle="No products found"
        emptyDescription={hasFilters ? 'Try a different search, category, or stock level.' : 'Add the first product to get started.'}
      />

      <Modal open={createOpen} title="New product" onClose={() => setCreateOpen(false)}>
        <ProductForm
          mode="create"
          initialValues={EMPTY_PRODUCT_FORM}
          submitLabel="Create product"
          onSubmit={async (payload) => {
            // Rejects with an ApiError on failure, so the form can show the server's field errors.
            const product = await createProduct.mutateAsync(payload)
            setCreateOpen(false)
            navigate(`/dashboard/products/${product.id}`)
          }}
          onCancel={() => setCreateOpen(false)}
        />
      </Modal>
    </div>
  )
}
