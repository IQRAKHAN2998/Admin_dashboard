import type { BrowserContext } from '@playwright/test'
import { apiWrite, assertOk } from './api'
import { uniqueEmail, uniqueName } from './demo-data'
import { newTestPassword } from './ui'

export type AdminRoleValue = 'super_admin' | 'admin' | 'viewer'

export interface TestAdmin {
  name: string
  email: string
  password: string
  role: AdminRoleValue
}

/**
 * Creates a throwaway admin through the API. Tests use these accounts for anything that changes an admin,
 * so the seeded demo accounts are never modified.
 */
export async function createTestAdmin(context: BrowserContext, role: AdminRoleValue): Promise<TestAdmin> {
  const admin: TestAdmin = {
    name: uniqueName('E2E Admin'),
    email: uniqueEmail('e2e.admin'),
    password: newTestPassword(),
    role,
  }
  const response = await apiWrite(context, 'POST', '/admins', admin)
  await assertOk(response, 'Creating a test admin')
  return admin
}
