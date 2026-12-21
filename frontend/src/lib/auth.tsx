import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api, ApiError, setUnauthorizedHandler } from './api'
import type { CurrentAdmin } from '../types/api'
import { DEFAULT_DISPLAY_TIMEZONE, resolveTimeZone } from './timezone'

export const ME_QUERY_KEY = ['auth', 'me'] as const
export const SESSION_ENDED_MESSAGE = 'Your session has ended. Please sign in again.'

/**
 * Remove cached data for every query except the session query. AuthProvider observes the session query, and
 * QueryClient.clear() would detach that observer, so the session status would stop updating.
 */
function clearUserData(queryClient: QueryClient): void {
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_QUERY_KEY[0] })
}

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

interface AuthContextValue {
  admin: CurrentAdmin | null
  /** The timezone dates are shown in: the saved setting, or Asia/Karachi until it is known. */
  displayTimezone: string
  status: AuthStatus
  /** Shown on the login page after a session ends unexpectedly. */
  sessionNotice: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

/** The session cookie is HttpOnly, so the only way to learn who is signed in is to ask the server. */
async function fetchCurrentAdmin(): Promise<CurrentAdmin | null> {
  try {
    return await api.get<CurrentAdmin>('/auth/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)

  const meQuery = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: fetchCurrentAdmin,
    retry: false,
  })

  const admin = meQuery.data ?? null
  const status: AuthStatus = meQuery.isPending ? 'loading' : admin ? 'authenticated' : 'anonymous'
  const displayTimezone = resolveTimeZone(admin?.display_timezone) ?? DEFAULT_DISPLAY_TIMEZONE

  const signedInRef = useRef(false)
  useEffect(() => {
    signedInRef.current = admin !== null
  }, [admin])

  // Drop every cached response so the next person to sign in never sees the previous session's data.
  const endSession = useCallback(() => {
    clearUserData(queryClient)
    queryClient.setQueryData(ME_QUERY_KEY, null)
  }, [queryClient])

  useEffect(() => {
    setUnauthorizedHandler(() => {
      const wasSignedIn = signedInRef.current
      endSession()
      if (wasSignedIn) setSessionNotice(SESSION_ENDED_MESSAGE)
    })
    return () => setUnauthorizedHandler(null)
  }, [endSession])

  const login = useCallback(
    async (email: string, password: string) => {
      await api.post('/auth/login', { email, password })
      const current = await api.get<CurrentAdmin>('/auth/me')
      clearUserData(queryClient)
      setSessionNotice(null)
      queryClient.setQueryData(ME_QUERY_KEY, current)
    },
    [queryClient],
  )

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // Even if the server cannot be reached, the local session is cleared below.
    }
    setSessionNotice(null)
    endSession()
  }, [endSession])

  const value = useMemo<AuthContextValue>(
    () => ({ admin, displayTimezone, status, sessionNotice, login, logout }),
    [admin, displayTimezone, status, sessionNotice, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>')
  return context
}
