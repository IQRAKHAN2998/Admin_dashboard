import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { ToastViewport } from '../components/ui/ToastViewport'
import { AuthProvider } from '../lib/auth'
import { createQueryClient } from '../lib/queryClient'
import { ThemeProvider } from '../lib/theme'
import { appRoutes } from '../routes'

/**
 * Render the whole app (same providers and routes as production) at a given path.
 * Pass a query client to change retry behavior, for example createTestQueryClient() for error-state tests.
 */
export function renderApp(initialPath: string, queryClient: QueryClient = createQueryClient()) {
  const router = createMemoryRouter(appRoutes, { initialEntries: [initialPath] })
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <RouterProvider router={router} />
          <ToastViewport />
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  )
  return { ...utils, router, queryClient }
}

/**
 * Query client for error-state tests. It does not retry, so a failed request is reported at once.
 * The app's real client retries server errors, which takes longer than a test's default wait.
 */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}
