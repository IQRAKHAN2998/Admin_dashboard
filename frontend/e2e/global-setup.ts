import fs from 'node:fs/promises'
import { request, type FullConfig } from '@playwright/test'
import { AUTH_DIR, DEMO_ACCOUNTS, E2E_BASE_URL } from './helpers/demo-data'

const CSRF_COOKIE_NAME = 'csrf_token'
const CSRF_HEADER_NAME = 'X-CSRF-Token'
const MIN_PASSWORD_LENGTH = 8

type DemoAccount = (typeof DEMO_ACCOUNTS)[keyof typeof DEMO_ACCOUNTS]

async function loginAndSaveState(account: DemoAccount, password: string): Promise<void> {
  const context = await request.newContext({ baseURL: E2E_BASE_URL })
  try {
    const csrfResponse = await context.get('/api/auth/csrf')
    if (!csrfResponse.ok()) {
      throw new Error(`Could not fetch CSRF cookie for ${account.role} (HTTP ${csrfResponse.status()}).`)
    }

    const beforeLogin = await context.storageState()
    const csrfCookie = beforeLogin.cookies.find((cookie) => cookie.name === CSRF_COOKIE_NAME)
    if (!csrfCookie) throw new Error(`CSRF cookie was not set for ${account.role}.`)

    const loginResponse = await context.post('/api/auth/login', {
      headers: { [CSRF_HEADER_NAME]: csrfCookie.value },
      data: { email: account.email, password },
    })
    if (!loginResponse.ok()) {
      throw new Error(`Login failed for ${account.role} (HTTP ${loginResponse.status()}).`)
    }

    const meResponse = await context.get('/api/auth/me')
    if (!meResponse.ok()) {
      throw new Error(`/auth/me verification failed for ${account.role} (HTTP ${meResponse.status()}).`)
    }
    const me = (await meResponse.json()) as { email?: unknown; role?: unknown }
    if (typeof me.email !== 'string' || me.email.toLowerCase() !== account.email.toLowerCase()) {
      throw new Error(`Logged-in email did not match the expected ${account.role} account.`)
    }
    if (typeof me.role !== 'string' || me.role.toLowerCase() !== account.role) {
      throw new Error(`Logged-in role did not match the expected ${account.role} account.`)
    }

    await context.storageState({ path: account.authFile })
  } finally {
    await context.dispose()
  }
}

export default async function globalSetup(_config: FullConfig): Promise<void> {
  const password = process.env.SEED_ADMIN_PASSWORD
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_ADMIN_PASSWORD must be set in the environment (minimum ${MIN_PASSWORD_LENGTH} characters).`)
  }

  await fs.mkdir(AUTH_DIR, { recursive: true })
  for (const account of Object.values(DEMO_ACCOUNTS)) {
    await loginAndSaveState(account, password)
  }
}
