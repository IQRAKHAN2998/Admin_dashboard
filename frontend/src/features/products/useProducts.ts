import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import type { Page } from '../../types/api'
import type { Product, ProductSale, ProductWritePayload } from './types'

export const PAGE_SIZE = 10

export type StockFilter = 'all' | 'low'

export interface ProductListFilters {
  search: string
  /** Empty string means every category. */
  category: string
  stock: StockFilter
  page: number
}

export const productsKeys = {
  all: ['products'] as const,
  lists: ['products', 'list'] as const,
  list: (filters: ProductListFilters) => ['products', 'list', filters] as const,
  categories: ['products', 'categories'] as const,
  detail: (productId: number) => ['products', 'detail', productId] as const,
  sales: (productId: number, page: number) => ['products', 'sales', productId, page] as const,
}

/** Builds GET /products with the current filters. Blank search, empty category and 'all' stock are left out. */
export function buildProductListPath(filters: ProductListFilters): string {
  const params = new URLSearchParams({ page: String(filters.page), page_size: String(PAGE_SIZE) })
  const search = filters.search.trim()
  if (search) params.set('search', search)
  if (filters.category) params.set('category', filters.category)
  if (filters.stock === 'low') params.set('low_stock', 'true')
  return `/products?${params.toString()}`
}

export function useProductList(filters: ProductListFilters) {
  return useQuery({
    queryKey: productsKeys.list(filters),
    queryFn: () => api.get<Page<Product>>(buildProductListPath(filters)),
    // Keep the previous page on screen while the next one loads, so the table does not flash.
    placeholderData: keepPreviousData,
  })
}

export function useProductCategories() {
  return useQuery({
    queryKey: productsKeys.categories,
    queryFn: () => api.get<string[]>('/products/categories'),
  })
}

export function useProduct(productId: number) {
  return useQuery({
    queryKey: productsKeys.detail(productId),
    queryFn: () => api.get<Product>(`/products/${productId}`),
  })
}

export function useProductSales(productId: number, page: number) {
  return useQuery({
    queryKey: productsKeys.sales(productId, page),
    queryFn: () => api.get<Page<ProductSale>>(`/products/${productId}/sales?page=${page}&page_size=${PAGE_SIZE}`),
  })
}

export function useCreateProduct() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ProductWritePayload) => api.post<Product>('/products', payload),
    onSuccess: (product) => {
      queryClient.setQueryData(productsKeys.detail(product.id), product)
      void queryClient.invalidateQueries({ queryKey: productsKeys.lists })
      void queryClient.invalidateQueries({ queryKey: productsKeys.categories })
    },
  })
}

export function useUpdateProduct(productId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (changes: Partial<ProductWritePayload>) => api.patch<Product>(`/products/${productId}`, changes),
    onSuccess: (product) => {
      queryClient.setQueryData(productsKeys.detail(productId), product)
      void queryClient.invalidateQueries({ queryKey: productsKeys.lists })
      void queryClient.invalidateQueries({ queryKey: productsKeys.categories })
    },
  })
}

export function useDeleteProduct(productId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.delete<void>(`/products/${productId}`),
    onSuccess: () => {
      // The product no longer exists, so drop its cached data instead of refetching it.
      queryClient.removeQueries({ queryKey: productsKeys.detail(productId) })
      queryClient.removeQueries({ queryKey: ['products', 'sales', productId] })
      void queryClient.invalidateQueries({ queryKey: productsKeys.lists })
      void queryClient.invalidateQueries({ queryKey: productsKeys.categories })
    },
  })
}
