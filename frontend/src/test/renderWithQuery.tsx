import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createQueryClient } from '../lib/queryClient'

/**
 * A query client that does not retry failed requests. Production retries server errors twice with a delay,
 * which would make error-state tests slower than the default wait time. Use it only in tests.
 */
export function createTestQueryClient(): QueryClient {
  const client = createQueryClient()
  client.setDefaultOptions({
    queries: { staleTime: 30000, refetchOnWindowFocus: false, retry: false },
    mutations: { retry: false },
  })
  return client
}

/** Render one component inside a query client, for component tests that do not need routing. */
export function renderWithQuery(ui: ReactElement, queryClient: QueryClient = createTestQueryClient()): RenderResult {
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}
