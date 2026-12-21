import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const E2E_BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

const HELPERS_DIR = path.dirname(fileURLToPath(import.meta.url))
export const AUTH_DIR = path.resolve(HELPERS_DIR, '..', '.auth')

// Backend role values are lowercase. Do not change these to uppercase.
export const DEMO_ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  VIEWER: 'viewer',
} as const

export type DemoRole = (typeof DEMO_ROLES)[keyof typeof DEMO_ROLES]

/**
 * Seeded demo admins. All share SEED_ADMIN_PASSWORD from the environment.
 * The password is intentionally NOT stored in this file.
 */
export const DEMO_ACCOUNTS = {
  superAdmin: {
    email: 'root@example.com',
    role: DEMO_ROLES.SUPER_ADMIN,
    authFile: path.join(AUTH_DIR, 'super-admin.json'),
  },
  admin: {
    email: 'admin@example.com',
    role: DEMO_ROLES.ADMIN,
    authFile: path.join(AUTH_DIR, 'admin.json'),
  },
  viewer: {
    email: 'viewer@example.com',
    role: DEMO_ROLES.VIEWER,
    authFile: path.join(AUTH_DIR, 'viewer.json'),
  },
} as const

let counter = 0

/** Returns a short string that is unique within this test run. Contains only letters, digits and dashes. */
export function uniqueSuffix(): string {
  counter += 1
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 7)}`
}

/**
 * Example: e2e.k3j2x9-1-a2b3c@example.com
 * example.com is used on purpose. The backend's EmailStr rejects reserved domains such as example.test.
 */
export function uniqueEmail(prefix = 'e2e'): string {
  return `${prefix}.${uniqueSuffix()}@example.com`
}

/** Example: E2E Customer k3j2x9-1-a2b3c */
export function uniqueName(prefix = 'E2E'): string {
  return `${prefix} ${uniqueSuffix()}`
}
