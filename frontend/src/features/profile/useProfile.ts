import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { ME_QUERY_KEY } from '../../lib/auth'
import type { CurrentAdmin } from '../../types/api'

/** Self-service account changes. Mirrors PATCH /auth/me and POST /auth/change-password in backend/app/api/auth.py. */

export interface PasswordChange {
  current_password: string
  new_password: string
}

/** Saves the caller's display name and refreshes the cached session, so the top bar shows the new name. */
export function useUpdateDisplayName() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => api.patch<CurrentAdmin>('/auth/me', { name }),
    onSuccess: (updated) => {
      queryClient.setQueryData(ME_QUERY_KEY, updated)
    },
  })
}

/**
 * Changes the caller's password. The server signs out every other session. This browser stays signed in
 * because the server reissues its cookie, so the cached session needs no change here.
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: (body: PasswordChange) => api.post<void>('/auth/change-password', body),
  })
}
