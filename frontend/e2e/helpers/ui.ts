import type { Page } from '@playwright/test'
import { uniqueSuffix } from './demo-data'

const MIN_PASSWORD_LENGTH = 8

/** Reads the seeded demo password from the environment. The value is never printed or logged. */
export function seedPassword(): string {
  const value = process.env.SEED_ADMIN_PASSWORD
  if (!value || value.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_ADMIN_PASSWORD must be set in the environment (minimum ${MIN_PASSWORD_LENGTH} characters).`)
  }
  return value
}

/** A new password that meets the backend policy: at least 8 characters with a letter and a digit. */
export function newTestPassword(): string {
  return `Test${uniqueSuffix().replace(/[^a-zA-Z0-9]/g, '')}1`
}

/** Signs in through the real login form and waits until the dashboard opens. */
export async function signInThroughForm(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.waitForURL(/\/dashboard/)
}
