/** Customer shapes. Mirrors backend/app/schemas/user.py and backend/app/schemas/order.py. */

export type UserStatus = 'active' | 'inactive' | 'blocked'

export const USER_STATUSES: readonly UserStatus[] = ['active', 'inactive', 'blocked']

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
  blocked: 'Blocked',
}

export interface User {
  id: number
  name: string
  email: string
  phone: string | null
  status: UserStatus
  created_at: string
}

export interface CustomerOrderItem {
  id: number
  order_id: number
  product_id: number
  quantity: number
  /** Decimal values arrive as strings so no precision is lost. */
  unit_price: string
  subtotal: string
}

export interface CustomerOrder {
  id: number
  user_id: number
  total_amount: string
  status: string
  created_at: string
  items: CustomerOrderItem[]
}

/** Values typed into the create and edit form. Phone is empty when the customer has none. */
export interface UserFormValues {
  name: string
  email: string
  phone: string
  status: UserStatus
}

/** Body sent to POST /users and PATCH /users/{id}. A blank phone is sent as null. */
export interface UserWritePayload {
  name: string
  email: string
  phone: string | null
  status: UserStatus
}

export const EMPTY_USER_FORM: UserFormValues = {
  name: '',
  email: '',
  phone: '',
  status: 'active',
}

export function toUserPayload(values: UserFormValues): UserWritePayload {
  return {
    name: values.name.trim(),
    email: values.email.trim(),
    phone: values.phone.trim() || null,
    status: values.status,
  }
}

export function formValuesFromUser(user: User): UserFormValues {
  return {
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    status: user.status,
  }
}
