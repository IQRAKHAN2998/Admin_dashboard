import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { ME_QUERY_KEY } from '../../lib/auth'

/** System settings. Mirrors backend/app/schemas/settings.py. Super admins only. */

export const DISPLAY_TIMEZONE_OPTIONS = ['UTC', 'Asia/Karachi'] as const
export const DEFAULT_CURRENCY_OPTIONS = ['PKR'] as const

export type DisplayTimezone = (typeof DISPLAY_TIMEZONE_OPTIONS)[number]
export type DefaultCurrency = (typeof DEFAULT_CURRENCY_OPTIONS)[number]

export interface Settings {
  display_timezone: DisplayTimezone
  default_currency: DefaultCurrency
  low_stock_threshold: number
}

/** Only the fields that changed are sent, so a save never writes values the admin did not touch. */
export type SettingsChanges = Partial<Settings>

export const settingsKeys = {
  all: ['settings'] as const,
}

export function useSettings() {
  return useQuery({
    queryKey: settingsKeys.all,
    queryFn: () => api.get<Settings>('/settings'),
  })
}

export function useUpdateSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (changes: SettingsChanges) => api.patch<Settings>('/settings', changes),
    onSuccess: (saved) => {
      queryClient.setQueryData(settingsKeys.all, saved)
      // The display timezone also arrives on the session, so refresh it for the admin who just saved it.
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY })
    },
  })
}
