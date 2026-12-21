import { Mutation, MutationCache, QueryClient } from '@tanstack/react-query'
import { ApiError } from './api'
import { messageFor, shouldToast } from './errors'
import { toast } from './toast'

const MAX_RETRIES = 2

/**
 * Put this in a mutation's `meta` to show a toast when the mutation fails with an error that no form field can
 * show (see shouldToast). Mutations that display their own error, as every current one does, leave it out.
 *
 *   useMutation({ mutationFn, meta: TOAST_ON_ERROR })
 */
export const TOAST_ON_ERROR = { toastOnError: true } as const

export function createQueryClient(): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache({
      // The Mutation object is found by type, not by position, because its argument position differs between
      // TanStack Query 5.x releases.
      onError: (error: unknown, ...rest: unknown[]) => {
        const mutation = rest.find((argument) => argument instanceof Mutation) as Mutation | undefined
        if (mutation?.options.meta?.toastOnError === true && shouldToast(error)) {
          toast.error(messageFor(error))
        }
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 30000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // Client errors (bad request, forbidden, not found) will not succeed on retry.
          if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
          return failureCount < MAX_RETRIES
        },
      },
      mutations: { retry: false },
    },
  })
}

export const queryClient = createQueryClient()
