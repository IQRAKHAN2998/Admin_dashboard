export type AdminRole = 'super_admin' | 'admin' | 'viewer'

export interface Admin {
  id: number
  name: string
  email: string
  role: AdminRole
  is_active: boolean
  created_at: string
}

/** The signed-in admin's own record from GET /auth/me: the admin fields plus the saved display timezone. */
export interface CurrentAdmin extends Admin {
  display_timezone: string
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface FieldErrorDetail {
  field: string
  message: string
}

/** Error bodies the backend returns: {"detail": "..."} or the 422 shape with per-field errors. */
export interface ErrorBody {
  detail?: unknown
  errors?: FieldErrorDetail[]
}
